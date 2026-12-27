/**
 * Generation checkpoint: written before inference starts and updated before each tool step, so after a
 * native crash the next launch can say which step was unfinished. When an external-action tool may have
 * run, recovery tells the person to check before retrying; nothing is retried automatically. Cleared
 * when the turn finishes, stops or fails with an error JS handled. Stores no chat text and no secrets.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { classifyTool } from './tools/toolPolicy';
import logger from '../utils/logger';

export const GENERATION_CHECKPOINT_KEY = 'atlas-generation-checkpoint-v1';
const MAX_TOOL_STEPS = 12;

export type CheckpointPhase = 'before-inference' | 'inference' | 'tool';

export interface CheckpointToolStep {
  name: string;
  external: boolean;
}

export interface GenerationCheckpoint {
  chatId: string;
  startedAt: number;
  updatedAt: number;
  phase: CheckpointPhase;
  model?: string;
  backend?: string;
  contextLength?: number;
  promptChars: number;
  lastTool?: CheckpointToolStep;
  toolSteps: CheckpointToolStep[];
  /** Set once the unfinished-turn notice was shown, so it is not shown again on every screen open. */
  reportedAt?: number;
}

export interface CheckpointStartInput {
  chatId: string;
  model?: string;
  backend?: string;
  contextLength?: number;
  promptChars?: number;
}

export interface CheckpointToolInput {
  chatId: string;
  tool: string;
}

/** Tool names that can change files, send data, run commands or touch another service. Pure. */
const EXTERNAL_ACTION_TOOLS = new Set([
  'write_file', 'manage_document', 'update_project_document', 'create_web_page', 'build_mini_app',
  'coding_task', 'debug_code', 'email', 'draft_message', 'queue_for_approval', 'remember',
  'run_shell', 'run_code', 'delete_file', 'delete_message',
]);
export function isExternalActionTool(name: string, args?: Record<string, unknown>): boolean {
  if (!name) return false;
  if (EXTERNAL_ACTION_TOOLS.has(name)) return true;
  const risk = classifyTool(name, args);
  return risk === 'send' || risk === 'execute' || /^github_|^ssh_|^browse_(click|type|key)$/.test(name);
}

/** undefined = not read from storage yet; null = no checkpoint. */
let cached: GenerationCheckpoint | null | undefined;
let writeChain: Promise<void> = Promise.resolve();

async function readStored(): Promise<GenerationCheckpoint | null> {
  try {
    const raw = await AsyncStorage.getItem(GENERATION_CHECKPOINT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { checkpoint?: unknown };
    const cp = parsed.checkpoint as GenerationCheckpoint | undefined;
    return cp && typeof cp.chatId === 'string' ? cp : null;
  } catch { return null; }
}

async function load(): Promise<GenerationCheckpoint | null> {
  if (cached === undefined) cached = await readStored();
  return cached;
}

function persist(checkpoint: GenerationCheckpoint | null): Promise<void> {
  const task = writeChain.then(async () => {
    if (!checkpoint) await AsyncStorage.removeItem(GENERATION_CHECKPOINT_KEY);
    else await AsyncStorage.setItem(GENERATION_CHECKPOINT_KEY, JSON.stringify({ checkpoint }));
  });
  writeChain = task.catch(() => undefined);
  return writeChain;
}

async function persistSafe(checkpoint: GenerationCheckpoint | null): Promise<void> {
  try { await persist(checkpoint); } catch (error) { logger.warn('[CHECKPOINT] could not save the generation checkpoint:', error); }
}

/** Saves the checkpoint before inference begins. Best effort: a failed save never blocks a reply. */
export async function saveGenerationCheckpoint(input: CheckpointStartInput): Promise<void> {
  const now = Date.now();
  const existing = await load();
  // A second call for the same running turn keeps its start time and tool steps.
  const sameTurn = existing?.chatId === input.chatId && !existing.reportedAt;
  const checkpoint: GenerationCheckpoint = {
    chatId: input.chatId,
    startedAt: sameTurn ? existing.startedAt : now,
    updatedAt: now,
    phase: 'before-inference',
    ...(input.model ? { model: input.model } : sameTurn && existing.model ? { model: existing.model } : {}),
    ...(input.backend ? { backend: input.backend } : sameTurn && existing.backend ? { backend: existing.backend } : {}),
    ...(input.contextLength ? { contextLength: input.contextLength } : sameTurn && existing.contextLength ? { contextLength: existing.contextLength } : {}),
    promptChars: input.promptChars ?? (sameTurn ? existing.promptChars : 0),
    ...(sameTurn && existing.lastTool ? { lastTool: existing.lastTool } : {}),
    toolSteps: sameTurn ? existing.toolSteps : [],
  };
  cached = checkpoint;
  await persistSafe(checkpoint);
}

/** Notes one tool step right before the tool runs, so a crash inside it names the step. */
export async function noteGenerationToolStep(input: CheckpointToolInput): Promise<void> {
  const existing = await load();
  if (!existing || existing.chatId !== input.chatId) return;
  const step: CheckpointToolStep = { name: input.tool, external: isExternalActionTool(input.tool) };
  const checkpoint: GenerationCheckpoint = {
    ...existing,
    updatedAt: Date.now(),
    phase: 'tool',
    lastTool: step,
    toolSteps: [...existing.toolSteps, step].slice(-MAX_TOOL_STEPS),
  };
  cached = checkpoint;
  await persistSafe(checkpoint);
}

/** Clears the checkpoint when a turn finishes or stops. With a chat id, only that chat's checkpoint is cleared. */
export async function clearGenerationCheckpoint(chatId?: string): Promise<void> {
  const existing = await load();
  if (!existing) return;
  if (chatId && existing.chatId !== chatId) return;
  cached = null;
  await persistSafe(null);
}

/** The saved checkpoint, without marking it as reported. */
export async function readGenerationCheckpoint(): Promise<GenerationCheckpoint | null> {
  return load();
}

/**
 * Returns the unfinished turn left by a crash once, and marks it as reported so the notice is not
 * shown again on every chat open. Never retries anything by itself.
 */
export async function recoverUnfinishedGeneration(): Promise<GenerationCheckpoint | null> {
  const checkpoint = await load();
  if (!checkpoint || checkpoint.reportedAt) return null;
  const marked: GenerationCheckpoint = { ...checkpoint, reportedAt: Date.now(), updatedAt: Date.now() };
  cached = marked;
  await persistSafe(marked);
  return marked;
}

/** Plain message for the unfinished-turn notice. Pure. */
export function describeUnfinishedGeneration(checkpoint: GenerationCheckpoint): string {
  const last = checkpoint.lastTool;
  const external = !!last?.external || checkpoint.toolSteps.some((step) => step.external);
  const model = checkpoint.model ? ` with ${checkpoint.model}` : '';
  const step = last
    ? `The unfinished step was the "${last.name}" tool.`
    : 'The reply had not produced an answer yet.';
  const caution = external
    ? 'That tool can change files or reach another service, so it may have run before the app closed. Check the chat and any changed files before you retry; nothing is repeated automatically.'
    : 'Nothing was sent or changed outside the app by the unfinished step.';
  return `Atlantis closed while writing a reply${model}. ${step} ${caution} Retry repeats the last request. Open chat settings to change the model or context first.`;
}

/** Test helper: reload the checkpoint from storage, as a new app launch does. */
export function reloadGenerationCheckpointForTests(): void {
  writeChain = Promise.resolve();
  cached = undefined;
}

/** Test helper: forget the saved checkpoint. */
export async function resetGenerationCheckpointForTests(): Promise<void> {
  cached = null;
  writeChain = Promise.resolve();
  try { await AsyncStorage.removeItem(GENERATION_CHECKPOINT_KEY); } catch { /* nothing to clear */ }
}
