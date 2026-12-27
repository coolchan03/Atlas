/**
 * Reply pause gate and visible context budget (audit E06). Pause and resume are cooperative: the chat tool loop
 * calls waitWhilePaused before its next model call or tool call, so resuming continues the same reply. The context
 * budget is an estimate from message text (about 4 characters to a token), shown so the person can see how full
 * the window is before a reply is cut. The gate is a plain module so the loop can import it without a store cycle.
 */
import { create } from 'zustand';

export interface ContextBudget {
  usedTokens: number;
  maxTokens: number;
  percent: number;
  level: 'ok' | 'near' | 'full';
  label: string;
}

interface ReplyControlState {
  paused: Record<string, true>;
}

export const useReplyControl = create<ReplyControlState>(() => ({ paused: {} }));

const waiters = new Map<string, Array<() => void>>();

export const isReplyPaused = (chatId: string | undefined): boolean =>
  !!chatId && !!useReplyControl.getState().paused[chatId];

/** Ask the reply in this chat to pause before its next step. */
export function pauseReply(chatId: string): void {
  useReplyControl.setState((state) => ({ paused: { ...state.paused, [chatId]: true } }));
}

/** Resume a paused reply in this chat; the waiting loop continues on the same job. */
export function resumeReply(chatId: string): void {
  useReplyControl.setState((state) => {
    const paused = { ...state.paused };
    delete paused[chatId];
    return { paused };
  });
  const list = waiters.get(chatId) ?? [];
  waiters.delete(chatId);
  for (const resolve of list) resolve();
}

/**
 * Resolves at once when the reply is not paused. While paused, it waits for resumeReply, or rejects when the
 * abort signal fires (Stop), so a stopped chat never stays stuck on the gate.
 */
export function waitWhilePaused(chatId: string | undefined, signal?: AbortSignal): Promise<void> {
  if (!chatId || !isReplyPaused(chatId)) return Promise.resolve();
  if (signal?.aborted) return Promise.reject(new Error('The reply was stopped while it was paused.'));
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      waiters.set(chatId, (waiters.get(chatId) ?? []).filter((fn) => fn !== done));
      reject(new Error('The reply was stopped while it was paused.'));
    };
    const done = () => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    };
    waiters.set(chatId, [...(waiters.get(chatId) ?? []), done]);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/** Rough token estimate from text: about 4 characters to a token. Pure. */
export function estimateTokens(text: string): number {
  return Math.ceil(Math.max(0, text.trim().length) / 4);
}

/** Total text of the given messages, for the context budget. Pure. */
export function messagesText(messages: Array<{ content?: unknown }>): string {
  return messages.map((message) => (typeof message.content === 'string' ? message.content : '')).join('\n');
}

/** Context-window budget from used and maximum tokens. Pure. */
export function contextBudget(usedTokens: number, maxTokens: number): ContextBudget {
  const max = Math.max(1, Math.floor(maxTokens));
  const used = Math.max(0, Math.floor(usedTokens));
  const percent = Math.min(100, Math.round((used / max) * 100));
  const level: ContextBudget['level'] = percent >= 90 ? 'full' : percent >= 70 ? 'near' : 'ok';
  const left = Math.max(0, max - used);
  const label = level === 'full'
    ? `Context almost full: about ${used} of ${max} tokens used (${percent}%).`
    : level === 'near'
      ? `Context filling up: about ${used} of ${max} tokens used (${percent}%), about ${left} left.`
      : `Context: about ${used} of ${max} tokens used (${percent}%).`;
  return { usedTokens: used, maxTokens: max, percent, level, label };
}

export interface BudgetMessagesInput {
  messages: Array<{ content?: unknown }>;
  /** System prompt and notes added to the turn. */
  extraText?: string;
  maxTokens: number;
}

/** Context budget for one chat turn, including the system prompt text. Pure. */
export function messageContextBudget(input: BudgetMessagesInput): ContextBudget {
  const text = `${input.extraText ?? ''}\n${messagesText(input.messages)}`;
  return contextBudget(estimateTokens(text), input.maxTokens);
}
