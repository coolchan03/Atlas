/**
 * Per-chat goal state, kept on the device. The store is a thin wrapper over the pure goal rules in goal.ts.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { applyGoalAction, verifyGoalOutcome, type ChatGoal, type GoalActionResult } from './goal';

interface GoalStore {
  goals: Record<string, ChatGoal>;
  run: (chatId: string, args: Record<string, unknown>) => GoalActionResult;
  countRound: (chatId: string) => void;
  countToolCall: (chatId: string) => void;
  verify: (chatId: string, check: { verifiedBy: string; ok: boolean; note: string }) => ChatGoal | null;
  clear: (chatId: string) => void;
}

export const useGoalStore = create<GoalStore>()(persist((set, get) => ({
  goals: {},
  run: (chatId, args) => {
    const result = applyGoalAction(get().goals[chatId] ?? null, args);
    set((s) => {
      const goals = { ...s.goals };
      if (result.goal) goals[chatId] = result.goal; else delete goals[chatId];
      return { goals };
    });
    return result;
  },
  countRound: (chatId) => set((s) => {
    const goal = s.goals[chatId];
    if (!goal || goal.status !== 'active') return s;
    const now = Date.now();
    return { goals: { ...s.goals, [chatId]: { ...goal, rounds: goal.rounds + 1, lastRoundAt: now, nextRoundAt: undefined, updatedAt: now } } };
  }),
  countToolCall: (chatId) => set((s) => {
    const goal = s.goals[chatId];
    if (!goal || goal.status !== 'active') return s;
    return { goals: { ...s.goals, [chatId]: { ...goal, toolCalls: (goal.toolCalls ?? 0) + 1, updatedAt: Date.now() } } };
  }),
  verify: (chatId, check) => {
    const current = get().goals[chatId] ?? null;
    if (!current) return null;
    const next = verifyGoalOutcome(current, check);
    if (next) set((s) => ({ goals: { ...s.goals, [chatId]: next } }));
    return next;
  },
  clear: (chatId) => set((s) => {
    const goals = { ...s.goals };
    delete goals[chatId];
    return { goals };
  }),
}), { name: 'atlas-goals', version: 1, storage: createJSONStorage(() => AsyncStorage) }));

/** The active goal of a chat, or null. Reads without a React hook. */
export function getActiveGoal(chatId: string | undefined): ChatGoal | null {
  if (!chatId) return null;
  const goal = useGoalStore.getState().goals[chatId];
  return goal && goal.status === 'active' ? goal : null;
}

/** Any goal of a chat, including paused, done or blocked. */
export function getGoal(chatId: string | undefined): ChatGoal | null {
  return chatId ? useGoalStore.getState().goals[chatId] ?? null : null;
}

/** Marks an active goal blocked when a safety cap or budget is reached, so the chat does not claim it is still running. */
export function stopGoalAtLimit(chatId: string | undefined, reason: string): void {
  if (!chatId) return;
  const goal = useGoalStore.getState().goals[chatId];
  if (!goal || goal.status !== 'active') return;
  useGoalStore.setState((s) => ({ goals: { ...s.goals, [chatId]: { ...goal, status: 'blocked', note: reason, updatedAt: Date.now() } } }));
}

/** Sets a backoff time so the next automatic round waits. */
export function deferGoalRound(chatId: string | undefined, nextRoundAt: number): void {
  if (!chatId) return;
  const goal = useGoalStore.getState().goals[chatId];
  if (!goal || goal.status !== 'active') return;
  useGoalStore.setState((s) => ({ goals: { ...s.goals, [chatId]: { ...goal, nextRoundAt, updatedAt: Date.now() } } }));
}
