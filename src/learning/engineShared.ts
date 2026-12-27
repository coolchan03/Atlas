/** Shared state, status, model loading and the one model call used by every learning step. */
import { runBackgroundJob, fitPrompt } from '../services/llmJobQueue';
import { localUniqueId } from '../utils/uniqueId';
import { llmService } from '../services/llm';
import { liteRTService } from '../services/litert';
import { activeModelService } from '../services/activeModelService';
import { useAppStore } from '../stores/appStore';
import { useLearningStore } from './store';
import type { Message } from '../types';
import logger from '../utils/logger';
import { ensureTextModel } from '../atlasTools/models';
import { learningKnowledgeDb } from './knowledgeDb';
import { MasteryStore } from './masteryStore';
import { MemoryLedger } from './memoryLedger';
import { budgetFor } from './workingContext';
import { ExamStore } from './exams';
import { Playbook } from './playbook';
import type { LearnConfig } from './store';
import {
  defaultThinkingSetting, normalizeThinkingSetting, resolveThinkingRequest, thinkingCapabilities,
  thinkingGenerationOptions, type ThinkingSetting,
} from './roleThinking';

export type Role = 'learner' | 'judge' | 'manager';
/** The one owner of the running cycle's flags, models and stop request. Every step reads and writes it here, never a copy. */
export const ctl = {
  running: false,
  stopRequested: false,
  roleModels: { learner: '', judge: '', manager: '' } as Record<Role, string>,
  roleThinking: { learner: defaultThinkingSetting(), judge: defaultThinkingSetting(), manager: defaultThinkingSetting() } as Record<Role, ThinkingSetting>,
  baseModel: '',
};

/** Copy the saved per-role models and reasoning settings into the running cycle. */
export function syncRoleConfig(cfg: LearnConfig): void {
  ctl.roleModels = {
    learner: cfg.learnerModelId || ctl.baseModel,
    judge: cfg.judgeModelId || ctl.baseModel,
    manager: cfg.managerModelId || ctl.baseModel,
  };
  ctl.roleThinking = {
    learner: normalizeThinkingSetting(cfg.learnerThinking),
    judge: normalizeThinkingSetting(cfg.judgeThinking),
    manager: normalizeThinkingSetting(cfg.managerThinking),
  };
}
let statusListener: ((s: string) => void) | null = null;

export const mastery = new MasteryStore(learningKnowledgeDb);
export const memory = new MemoryLedger(learningKnowledgeDb);
export const exams = new ExamStore(learningKnowledgeDb);
/** Scored lessons the roles share across runs and across models (plain text, so any model can read them). */
export const playbook = new Playbook(learningKnowledgeDb);
/** Share of a step's prompt budget for playbook lessons. */
export const PLAYBOOK_SHARE = 0.12;
/** The model a role runs on, recorded beside the lessons it writes. */
export const modelFor = (role: Role): string => ctl.roleModels[role] || ctl.baseModel || '';

/** The ledger is optional storage: if it is unavailable the cycle still runs, with what it has. */
export const safely = <T,>(job: () => T, fallback: T): T => { try { return job(); } catch (e) { logger.log(`[Learning] ledger unavailable: ${String(e)}`); return fallback; } };

export const isLearning = (): boolean => ctl.running;
export const onLearningStatus = (fn: ((s: string) => void) | null): void => { statusListener = fn; };
export const status = (s: string) => statusListener?.(s);

export const msg = (role: Message['role'], content: string): Message => ({
  id: localUniqueId(role), role, content, timestamp: Date.now(),
});
export const clean = (t: string): string => t.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<\/?think>/gi, '').replace(/\*\*/g, '').trim();
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const L = () => useLearningStore.getState();

export const modelContextTokens = (): number => !llmService.isModelLoaded() && liteRTService.isModelLoaded() ? (liteRTService.getContextUsage().max || 2048) : (llmService.getPerformanceSettings().contextLength || 2048);

/** The room a step has for stored notes and passages: a share of the loaded model's context, halved while the phone is saving power or hot. */
export function stepBudget(share: number): number {
  return budgetFor(modelContextTokens(), share, underPressure());
}
export const underPressure = (): boolean => { try { return !!require('../atlasTools/lowPowerState').lowPowerActive(); } catch { return false; } };

export async function ensureModel(): Promise<void> {
  if (llmService.isModelLoaded() || liteRTService.isModelLoaded()) return;
  const id = useAppStore.getState().activeModelId;
  if (!id) throw new Error('No model selected. Load a text model first (Models tab).');
  status('Loading the model…');
  await activeModelService.loadTextModel(id);
  if (!llmService.isModelLoaded() && !liteRTService.isModelLoaded()) throw new Error('The model could not be loaded.');
}

export async function ask(system: string, user: string, role: Role): Promise<string> {
  if (llmService.isCurrentlyGenerating()) status('Waiting for the chat to finish…');
  return runBackgroundJob(async () => {
  if (ctl.stopRequested) throw new Error('stopped');
  if (new Set([ctl.roleModels.learner, ctl.roleModels.judge, ctl.roleModels.manager]).size > 1 || ctl.roleModels[role] !== ctl.baseModel) {
    await ensureTextModel(ctl.roleModels[role] || null, status);
  }
  await ensureModel();
  // Keep the prompt inside the model's memory (about 3 characters per token).
  const ctx = modelContextTokens();
  const maxChars = Math.max(2500, (ctx - 700) * 3);
  // Keep both the start (task) and the end (instructions and reply format) when trimming;
  // cutting only the end used to drop the instructions, so the reply could not be parsed.
  const u = fitPrompt(user, Math.max(800, maxChars - system.length));
  const usingLiteRT = !llmService.isModelLoaded() && liteRTService.isModelLoaded();
  const supportsNative = !usingLiteRT && typeof (llmService as unknown as { supportsThinking?: () => boolean }).supportsThinking === 'function'
    ? llmService.supportsThinking()
    : false;
  const request = resolveThinkingRequest(ctl.roleThinking[role], thinkingCapabilities({ engine: usingLiteRT ? 'litert' : 'llama', supportsNative }));
  if (request.status === 'unsupported') logger.log(`[Learning] Thinking setting for ${role} is unsupported: ${request.reason ?? ''}`);
  const options = thinkingGenerationOptions(request);
  const out = usingLiteRT
    ? await liteRTService.generateToolSelection(system, u)
    : await llmService.generateResponse([msg('system', system), msg('user', u)], options as Parameters<typeof llmService.generateResponse>[1]);
  return clean(out);
  }, { maxWaitMs: 30 * 60_000, shouldStop: () => ctl.stopRequested, label: 'Teach the AI' });
}
