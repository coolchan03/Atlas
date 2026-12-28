/* eslint-disable complexity, max-params -- Shared skill execution keeps contract checks, retries and checkpoints in one path. */
/**
 * One shared execution path for every skill, whether it starts from chat, agent mode, a direct launch, a scheduled
 * task or a project shortcut. It resolves the contract immediately before running, checks the input, saves the run id,
 * step, outputs and checkpoint after every step, bounds retries, detects repeated steps without progress, validates the
 * real result and keeps the input when setup, permission or offline is missing.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { generateId } from '../utils/generateId';
import type { ParsedSkill } from './parseSkill';
import { defaultSkillRuntime, type SkillRuntime } from './skillCapabilities';
import { resolveSkillContract, type SkillContract } from './skillContract';

export type SkillRunPhase = 'queued' | 'running' | 'waiting-for-input' | 'paused' | 'canceled' | 'failed' | 'verified-complete';

export interface SkillInputFile { name: string; text: string; source?: string; page?: number; paragraph?: number }

export type SkillEntryPoint = 'chat' | 'agent-mode' | 'direct-launch' | 'scheduled-task' | 'project-shortcut' | 'project';

export interface SkillRunInput {
  request: string;
  projectId?: string | null;
  files?: SkillInputFile[];
  sourceLocations?: string[];
  /** Where the run started. Every entry point uses this same execution path. */
  entry?: SkillEntryPoint;
}

export interface SkillRunOutput { step: number; value: unknown; validated: boolean; detail: string }

export interface SkillRunRecord {
  runId: string;
  skillId: string;
  skillName: string;
  projectId: string | null;
  entry: SkillEntryPoint;
  phase: SkillRunPhase;
  step: number;
  input: SkillRunInput;
  checkpoint: Record<string, unknown>;
  outputs: SkillRunOutput[];
  attempts: number;
  error?: string;
  remedy?: string;
  createdAt: number;
  updatedAt: number;
}

interface SkillRunState {
  runs: SkillRunRecord[];
  put: (run: SkillRunRecord) => void;
}

/** Saved skill runs. They survive a restart, so a resumed run continues from its last validated step. */
export const useSkillRuns = create<SkillRunState>()(persist((set) => ({
  runs: [],
  put: (run) => set((state) => {
    const exists = state.runs.some((item) => item.runId === run.runId);
    return { runs: exists ? state.runs.map((item) => (item.runId === run.runId ? run : item)) : [...state.runs, run].slice(-100) };
  }),
}), {
  name: 'atlas-skill-runs',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (state) => ({ runs: state.runs }),
}));

export interface SkillStepContext {
  skill: ParsedSkill;
  contract: SkillContract;
  input: SkillRunInput;
  run: SkillRunRecord;
  checkpoint: Record<string, unknown>;
  step: number;
  attempt: number;
  signal?: AbortSignal;
}

export interface SkillStepResult {
  value?: unknown;
  checkpoint?: Record<string, unknown>;
  done?: boolean;
  waitingForInput?: boolean;
  detail?: string;
}

export type SkillStepExecutor = (context: SkillStepContext) => Promise<SkillStepResult>;
export type SkillStepValidator = (context: { skill: ParsedSkill; input: SkillRunInput; step: number; value: unknown; detail?: string }) => { ok: boolean; detail: string };

export interface ExecuteSkillOptions {
  runtime?: SkillRuntime;
  offline?: boolean;
  projectId?: string | null;
  signal?: AbortSignal;
  resumeRunId?: string;
  maxSteps?: number;
  retries?: number;
  execute?: SkillStepExecutor;
  validate?: SkillStepValidator;
}

function record(run: SkillRunRecord): SkillRunRecord {
  const next = { ...run, updatedAt: Date.now() };
  useSkillRuns.getState().put(next);
  return next;
}

/** The saved run for an id, or undefined. */
export function getSkillRun(runId: string): SkillRunRecord | undefined {
  return useSkillRuns.getState().runs.find((run) => run.runId === runId);
}

function newRun(skill: ParsedSkill, input: SkillRunInput, projectId: string | null): SkillRunRecord {
  return {
    runId: `skill-${generateId()}`, skillId: skill.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'skill',
    skillName: skill.name, projectId, entry: input.entry ?? 'direct-launch', phase: 'queued', step: 0, input, checkpoint: {}, outputs: [], attempts: 0,
    createdAt: Date.now(), updatedAt: Date.now(),
  };
}

function defaultValidator({ step, value }: { step: number; value: unknown }): { ok: boolean; detail: string } {
  return value === undefined || value === null || value === ''
    ? { ok: false, detail: `Step ${step} returned no result.` }
    : { ok: true, detail: `Step ${step} returned a result.` };
}

async function defaultExecutor(context: SkillStepContext): Promise<SkillStepResult> {
  if (context.contract.health.recipeOnly || context.contract.health.capability.instructionOnly) {
    return { value: context.skill.body, done: true, detail: 'Loaded the skill instructions.' };
  }
  return { waitingForInput: true, detail: 'This skill needs an action tool. Choose an executor with access to the listed tools.' };
}

function stoppedResult(run: SkillRunRecord): SkillRunRecord {
  return record({ ...run, phase: 'canceled', remedy: 'The run was stopped. The input and checkpoint are saved. Start again to continue.' });
}

function inputProblem(input: SkillRunInput): string | null {
  if (!input || typeof input !== 'object') return 'Give the skill a request.';
  if (typeof input.request !== 'string' || !input.request.trim()) return 'Type what you want the skill to do.';
  const files = input.files ?? [];
  for (const file of files) {
    if (!file || typeof file.name !== 'string' || !file.name.trim()) return 'Each selected file needs a name.';
    if (typeof file.text !== 'string') return `The file ${file.name} has no extracted text.`;
  }
  return null;
}

/** Resolves the contract, runs the saved steps, validates real results and returns the saved run. Never throws for a normal stop. */
export async function executeSkillContract(skill: ParsedSkill, input: SkillRunInput, options: ExecuteSkillOptions = {}): Promise<SkillRunRecord> {
  const runtime = options.runtime ?? defaultSkillRuntime();
  const projectId = options.projectId ?? input?.projectId ?? null;
  const contract = resolveSkillContract(skill, runtime, { offline: options.offline, projectId });
  const existing = options.resumeRunId ? getSkillRun(options.resumeRunId) : undefined;
  let run = existing ?? newRun(skill, input, projectId);
  const problem = inputProblem(run.input);
  if (problem) {
    return record({ ...run, phase: 'waiting-for-input', remedy: problem, checkpoint: run.checkpoint });
  }
  if (run.phase === 'verified-complete') return run;
  if (contract.status !== 'Ready' && contract.status !== 'Limited') {
    return record({ ...run, phase: 'paused', remedy: contract.remedy || `The skill status is ${contract.status}.`, checkpoint: run.checkpoint });
  }
  const maxSteps = Math.max(1, Math.min(20, options.maxSteps ?? 8));
  const retries = Math.max(0, Math.min(4, options.retries ?? 2));
  const execute = options.execute ?? defaultExecutor;
  const validate = options.validate ?? defaultValidator;
  const seenFailures = new Set<string>();
  run = record({ ...run, phase: 'running', remedy: undefined, error: undefined });
  for (let steps = 0; steps < maxSteps; steps += 1) {
    if (options.signal?.aborted) return stoppedResult(run);
    const step = run.step + 1;
    let lastProblem = '';
    for (let attempt = 1; attempt <= retries + 1; attempt += 1) {
      if (options.signal?.aborted) return stoppedResult(run);
      try {
        const result = await execute({ skill, contract, input: run.input, run, checkpoint: run.checkpoint, step, attempt, signal: options.signal });
        if (options.signal?.aborted) return stoppedResult(run);
        if (result.waitingForInput) {
          return record({
            ...run, phase: 'waiting-for-input', step: run.step, attempts: run.attempts + attempt,
            checkpoint: { ...run.checkpoint, ...(result.checkpoint ?? {}) },
            remedy: result.detail || 'The skill needs more input. The request is kept.',
          });
        }
        const value = result.value;
        const verdict = validate({ skill, input: run.input, step, value, detail: result.detail });
        if (verdict.ok) {
          const output: SkillRunOutput = { step, value, validated: true, detail: verdict.detail || result.detail || `Step ${step} verified.` };
          run = record({
            ...run, phase: result.done ? 'verified-complete' : 'running', step,
            outputs: [...run.outputs.filter((item) => item.step !== step), output],
            checkpoint: { ...run.checkpoint, ...(result.checkpoint ?? {}), lastStep: step },
            attempts: run.attempts + attempt, error: undefined, remedy: undefined,
          });
          lastProblem = '';
          break;
        }
        lastProblem = verdict.detail || `Step ${step} did not pass its check.`;
        const signature = `${step}:${lastProblem}:${JSON.stringify(value ?? null)}`;
        if (seenFailures.has(signature)) {
          return record({ ...run, phase: 'failed', attempts: run.attempts + attempt, error: 'The same step repeated without progress.', remedy: 'Check the input or the tool, then start again from the saved checkpoint.' });
        }
        seenFailures.add(signature);
      } catch (error) {
        if (options.signal?.aborted || (error as { name?: string })?.name === 'AbortError') return stoppedResult(run);
        lastProblem = (error as Error)?.message || String(error);
      }
      if (attempt === retries + 1 || options.signal?.aborted) break;
    }
    if (options.signal?.aborted) return stoppedResult(run);
    if (lastProblem) {
      return record({ ...run, phase: 'failed', attempts: run.attempts + retries + 1, error: lastProblem, remedy: contract.recoveryPath });
    }
    if (run.phase === 'verified-complete') return run;
  }
  return record({ ...run, phase: 'failed', error: `The skill did not finish in ${maxSteps} steps.`, remedy: 'Check the last valid step, then continue from the saved checkpoint.' });
}

/**
 * Entry wrapper for chat, agent mode, direct launch, scheduled tasks and project shortcuts. All five use the same
 * resolver, validation, saved-run store, checkpoint, bounded retry, cancellation and resume logic above.
 */
export function executeSkillFromEntry(entry: SkillEntryPoint, skill: ParsedSkill, input: SkillRunInput, options: ExecuteSkillOptions = {}): Promise<SkillRunRecord> {
  return executeSkillContract(skill, { ...input, entry }, options);
}
