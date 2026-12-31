/**
 * Helper agents, based on Hermes Agent's delegate_task: each helper gets its own temporary chat, sees only the goal and
 * context it is given, uses read-only or safe web tools, and returns one short answer. Helpers cannot ask the person
 * anything, change data, send messages, use the calendar, or delegate again. On a local model they run one at a time
 * because the phone has one context; with a remote model up to three run side by side.
 */
import { classifyTool } from '../services/tools/toolPolicy';
import { toolsForConversation } from '../services/tools/chatTools';
import { useChatStore } from '../stores/chatStore';

export const DELEGATE_MAX_TASKS = 4;
const REMOTE_CONCURRENCY = 3;
const MAX_GOAL_CHARS = 4000;
const MAX_CONTEXT_CHARS = 12000;
const MAX_RESULT_CHARS = 4000;

export interface DelegationTask { goal: string; context: string }
export interface DelegationResult { goal: string; result?: string; error?: string }
export interface DelegationContext { conversationId?: string; projectId?: string; signal?: AbortSignal }

/** Read tools that belong to the main chat, need the person, or would start more work. */
const BLOCKED_READ = new Set([
  'delegate_task', 'ask_person', 'ask_specialist', 'role_status', 'needs_person',
  'search_chats', 'read_tool_output', 'activate_skill', 'coding_tasks', 'work_in_steps',
  // A helper works in the background: it must not move the screen the person is on.
  'open_screen',
]);
/** Web reads a helper may use without asking the person. */
const SAFE_NETWORK = new Set([
  'web_search', 'read_url', 'youtube_transcript', 'find_image', 'science_data',
  'drug_label', 'standards_check', 'case_status', 'source_updates', 'vercel_status',
]);
const PLACEHOLDER_GOAL = /^(todo|task\s*\d+)$/i;
const TEMPLATE_MARKER = /<[A-Za-z][A-Za-z0-9]*(?:[ _-][A-Za-z0-9]+)+>|\{[A-Za-z][A-Za-z0-9]*(?:[ _-][A-Za-z0-9]+)+\}/;

/** Only read-only and safe web tools, from what the parent chat already has enabled. */
export function helperToolIds(enabled: string[]): string[] {
  return [...new Set(enabled)].filter((id) => {
    if (BLOCKED_READ.has(id)) return false;
    if (SAFE_NETWORK.has(id)) return true;
    return classifyTool(id) === 'read';
  });
}

function rawTaskList(args: Record<string, unknown>): unknown[] {
  if (Array.isArray(args.tasks)) return args.tasks;
  if (typeof args.tasks === 'string' && args.tasks.trim()) {
    try {
      const parsed: unknown = JSON.parse(args.tasks);
      if (!Array.isArray(parsed)) throw new Error('tasks must be a JSON array.');
      return parsed;
    } catch (error) {
      throw new Error(`tasks must be a JSON array of {"goal","context"}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (typeof args.goal === 'string' && args.goal.trim()) return [{ goal: args.goal, context: args.context }];
  throw new Error('Give one task in "goal" or several in "tasks" as a JSON array of {"goal","context"}.');
}

function checkTaskShape(task: unknown, index: number, batch: boolean): DelegationTask {
  if (!task || typeof task !== 'object' || Array.isArray(task)) throw new Error(`Task ${index + 1} must be an object with a goal.`);
  const entry = task as Record<string, unknown>;
  const goal = typeof entry.goal === 'string' ? entry.goal.trim() : '';
  if (!goal) throw new Error(`Task ${index + 1} has no goal.`);
  if (PLACEHOLDER_GOAL.test(goal.replace(/\s+/g, ' '))) throw new Error(`Task ${index + 1} has a placeholder goal. Write what the helper must do.`);
  const marker = TEMPLATE_MARKER.exec(goal);
  if (marker) throw new Error(`Task ${index + 1} has an unfilled placeholder (${marker[0]}). Put in the real value.`);
  if (batch && goal.length < 10) throw new Error(`Task ${index + 1} is too short. Write a clear goal so the helper knows what to do.`);
  const context = typeof entry.context === 'string' ? entry.context.trim() : '';
  return { goal: goal.slice(0, MAX_GOAL_CHARS), context: context.slice(0, MAX_CONTEXT_CHARS) };
}

/** Validates and normalizes the tasks from the tool arguments. Pure, so every limit is tested without a model. */
export function parseDelegateTasks(args: Record<string, unknown>): DelegationTask[] {
  const raw = rawTaskList(args);
  if (raw.length > DELEGATE_MAX_TASKS) throw new Error(`Too many tasks: ${raw.length}. Use at most ${DELEGATE_MAX_TASKS} helpers at once.`);
  const shared = typeof args.context === 'string' ? args.context.trim().slice(0, MAX_CONTEXT_CHARS) : '';
  const batch = raw.length > 1;
  return raw.map((task, index) => {
    const item = checkTaskShape(task, index, batch);
    return { goal: item.goal, context: item.context || shared };
  });
}

/** Runs `fn` over items with at most `limit` in flight, keeping their order. */
export async function mapWithLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    for (;;) {
      const index = next++;
      if (index >= items.length) return;
      results[index] = await fn(items[index], index);
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), items.length) }, worker));
  return results;
}

export const HELPER_SYSTEM = [
  'You are a helper agent working on one task for another assistant.',
  'You cannot see the main chat and cannot ask the person questions.',
  'Use the tools you have when they help. Do not change files, send messages, use the calendar, or delegate to another helper.',
  'If something is missing, say what is missing and give the best answer you can from the facts you have.',
  'Never claim you searched the web, opened a page or ran a tool unless that tool actually ran for this task and returned the result. Cite the result with its source when you use it.',
  'Do not invent facts you did not check. Finish with a short, clear answer for the main assistant.',
].join('\n');

const helperPrompt = (task: DelegationTask): string => task.context
  ? `${task.goal}\n\nContext from the main assistant:\n${task.context}`
  : task.goal;

function helperFailure(conversationId: string, signal?: AbortSignal): string | null {
  if (signal?.aborted) return 'Cancelled before the helper finished.';
  const chat = useChatStore.getState().conversations.find((c) => c.id === conversationId);
  const last = chat?.messages.slice().reverse().find((m) => m.role === 'assistant' && String(m.content ?? '').trim());
  if (last) return String(last.content).trim().slice(0, MAX_RESULT_CHARS);
  return null;
}

/** One helper turn in its own temporary chat. Returns a plain summary or a plain failure sentence. */
async function runHelper(
  task: DelegationTask, conversationId: string, opts: { toolIds: string[]; projectId?: string; signal?: AbortSignal },
): Promise<DelegationResult> {
  let reply = '';
  const now = Date.now();
  try {
    const { runRegisteredToolLoop } = require('../services/toolLoopRegistry') as typeof import('../services/toolLoopRegistry');
    await runRegisteredToolLoop({
      conversationId,
      messages: [
        { id: `helper-sys-${conversationId}`, role: 'system', content: HELPER_SYSTEM, timestamp: now },
        { id: `helper-user-${conversationId}`, role: 'user', content: helperPrompt(task), timestamp: now },
      ],
      enabledToolIds: opts.toolIds,
      ...(opts.projectId ? { projectId: opts.projectId } : {}),
      callbacks: {},
      isAborted: () => opts.signal?.aborted === true,
      onThinkingDone: () => undefined,
      onFinalResponse: (content: string) => { reply = String(content ?? '').trim(); },
    });
  } catch (error) {
    const fallback = helperFailure(conversationId, opts.signal);
    return fallback ? { goal: task.goal, result: fallback } : { goal: task.goal, error: error instanceof Error ? error.message : String(error) };
  }
  if (opts.signal?.aborted) return { goal: task.goal, error: 'Cancelled before the helper finished.' };
  if (!reply) return { goal: task.goal, error: 'The helper gave no answer.' };
  return { goal: task.goal, result: reply.slice(0, MAX_RESULT_CHARS) };
}

/** The text the main model reads: every helper goal and answer, or its failure. */
export function formatDelegationResults(results: DelegationResult[]): string {
  const done = results.filter((r) => r.result).length;
  const parts = results.map((r, index) => {
    const body = r.result ?? `Failed: ${r.error ?? 'no answer'}`;
    return `Helper ${index + 1}: ${r.goal}\n${body}`;
  });
  return `Helper agents finished ${done} of ${results.length}. They did not see this chat.\n\n${parts.join('\n\n')}`;
}

function concurrencyForModel(): number {
  try {
    const { isRemoteTextModelActive } = require('../services/engines') as typeof import('../services/engines');
    return isRemoteTextModelActive() ? REMOTE_CONCURRENCY : 1;
  } catch { return 1; }
}

/** Runs helper agents for a tool call and returns their answers as one text block. */
export async function runDelegateTask(args: Record<string, unknown>, context: DelegationContext = {}): Promise<string> {
  const tasks = parseDelegateTasks(args);
  const chat = useChatStore.getState();
  const parent = context.conversationId ? chat.conversations.find((c) => c.id === context.conversationId) : undefined;
  const toolIds = helperToolIds(toolsForConversation(parent));
  const projectId = context.projectId ?? parent?.projectId;
  const activeBefore = chat.activeConversationId;
  const ids = tasks.map((_, index) => chat.createConversation('helper', `Helper ${index + 1}`, undefined, true));
  const restore = () => {
    const state = useChatStore.getState();
    if (activeBefore && state.conversations.some((c) => c.id === activeBefore)) state.setActiveConversation(activeBefore);
  };
  restore();
  try {
    const results = await mapWithLimit(tasks, concurrencyForModel(), (task, index) =>
      runHelper(task, ids[index], { toolIds, projectId, signal: context.signal }));
    return formatDelegationResults(results);
  } finally {
    for (const id of ids) useChatStore.getState().deleteConversation(id);
    restore();
  }
}
