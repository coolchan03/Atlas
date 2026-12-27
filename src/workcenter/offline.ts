/**
 * Offline-first recovery (audit H14). Drafts are saved as you type and kept when the connection or model fails.
 * A failed action is retried on its own only when it is safe to repeat (a read); anything that sends, pays or
 * changes data waits for the person, so a lost connection never repeats a side effect.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { generateId } from '../utils/generateId';

export interface DraftRecord {
  key: string;
  text: string;
  updatedAt: number;
  sentAt?: number;
}

interface DraftState {
  drafts: Record<string, DraftRecord>;
  saveDraft: (key: string, text: string) => DraftRecord;
  markSent: (key: string) => void;
  removeDraft: (key: string) => void;
  clearSent: () => void;
}

export const useDraftRecovery = create<DraftState>()(persist((set, get) => ({
  drafts: {},
  saveDraft: (key, text) => {
    const previous = get().drafts[key];
    const draft: DraftRecord = { key, text, updatedAt: Date.now(), ...(previous?.sentAt ? { sentAt: previous.sentAt } : {}) };
    set((state) => ({ drafts: { ...state.drafts, [key]: draft } }));
    return draft;
  },
  markSent: (key) => {
    const draft = get().drafts[key];
    if (!draft) return;
    set((state) => ({ drafts: { ...state.drafts, [key]: { ...draft, sentAt: Date.now() } } }));
  },
  removeDraft: (key) => set((state) => {
    const drafts = { ...state.drafts };
    delete drafts[key];
    return { drafts };
  }),
  clearSent: () => set((state) => ({
    drafts: Object.fromEntries(Object.entries(state.drafts).filter(([, draft]) => !draft.sentAt)),
  })),
}), { name: 'atlas-reply-drafts', storage: createJSONStorage(() => AsyncStorage) }));

/** A short preview of a saved draft for the recovery panel. Pure. */
export function draftPreview(draft: DraftRecord, limit = 120): string {
  const clean = draft.text.replace(/\s+/g, ' ').trim();
  if (!clean) return 'Empty draft';
  return clean.length > limit ? `${clean.slice(0, limit - 1)}…` : clean;
}

export type FailureKind = 'network' | 'timeout' | 'server' | 'auth' | 'validation' | 'cancelled' | 'unknown';
export type RetryDecision = 'auto-retry' | 'manual-retry' | 'do-not-retry';

export interface RetryInput {
  kind: FailureKind;
  /** True when the action sends, pays, deletes or changes saved data. */
  sideEffect: boolean;
  status?: number;
}

export interface RetryVerdict {
  decision: RetryDecision;
  reason: string;
}

/** Decide whether a failed action may be retried automatically. Side effects never retry on their own. Pure. */
export function retryVerdict(input: RetryInput): RetryVerdict {
  if (input.kind === 'cancelled') return { decision: 'do-not-retry', reason: 'The person stopped this action, so it will not be retried.' };
  if (input.kind === 'auth') return { decision: 'do-not-retry', reason: 'Sign in or fix the key first; retrying will fail the same way.' };
  if (input.kind === 'validation') return { decision: 'do-not-retry', reason: 'The request or its arguments are not valid, so retrying will fail the same way.' };
  if (input.sideEffect) {
    return { decision: 'manual-retry', reason: 'This action sends, pays or changes data. Atlantis will not repeat it on its own; check the result first, then retry it yourself.' };
  }
  if (input.kind === 'network' || input.kind === 'timeout' || input.kind === 'server') {
    return { decision: 'auto-retry', reason: 'This read-only action can be tried again when the connection or server is back.' };
  }
  return { decision: 'do-not-retry', reason: 'This error cannot be retried safely.' };
}

export interface PendingRetry {
  id: string;
  label: string;
  tool?: string;
  decision: RetryDecision;
  reason: string;
  addedAt: number;
}

export interface RetryQueues {
  /** Read-only actions that may be tried again automatically. */
  safe: PendingRetry[];
  /** Actions that need the person before another try. */
  review: PendingRetry[];
}

export interface RetryItemInput extends RetryInput {
  label: string;
  tool?: string;
}

/** Put a failed action into the safe queue or the review list. Pure. */
export function planRetry(queues: RetryQueues, input: RetryItemInput, now: number = Date.now()): RetryQueues {
  const verdict = retryVerdict(input);
  if (verdict.decision === 'do-not-retry') return queues;
  const item: PendingRetry = { id: `retry-${generateId()}`, label: input.label, tool: input.tool, decision: verdict.decision, reason: verdict.reason, addedAt: now };
  return verdict.decision === 'auto-retry'
    ? { safe: [...queues.safe, item], review: queues.review }
    : { safe: queues.safe, review: [...queues.review, item] };
}

interface RetryState extends RetryQueues {
  add: (input: RetryItemInput) => RetryDecision;
  remove: (id: string) => void;
  clear: () => void;
}

export const useRetryQueue = create<RetryState>()(persist((set, get) => ({
  safe: [],
  review: [],
  add: (input) => {
    const verdict = retryVerdict(input);
    const next = planRetry({ safe: get().safe, review: get().review }, input);
    set({ safe: next.safe, review: next.review });
    return verdict.decision;
  },
  remove: (id) => set((state) => ({ safe: state.safe.filter((item) => item.id !== id), review: state.review.filter((item) => item.id !== id) })),
  clear: () => set({ safe: [], review: [] }),
}), { name: 'atlas-retry-queue', storage: createJSONStorage(() => AsyncStorage) }));

/** Plain words about what still works and what waits while offline. Pure. */
export function describeDegradation(input: { online: boolean; localModelLoaded: boolean }): string {
  if (!input.online) {
    return input.localModelLoaded
      ? 'No internet. Drafts are kept on this device. The loaded local model can still answer; read-only actions wait and will retry, while actions that send or change data wait for you.'
      : 'No internet and no local model is loaded. Drafts are kept on this device. Replies need a connection or a loaded local model; actions that send or change data never repeat on their own.';
  }
  return 'Connected. Drafts are kept as you type. Read-only actions may retry after a failure; actions that send, pay or change data never repeat on their own.';
}
