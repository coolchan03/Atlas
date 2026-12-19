/**
 * Per-chat goal state, kept on the device. The store is a thin wrapper over the pure goal rules in goal.ts.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { applyGoalAction, type ChatGoal, type GoalActionResult } from './goal';

interface GoalStore {
  goals: Record<string, ChatGoal>;
  run: (chatId: string, args: Record<string, unknown>) => GoalActionResult;
  countRound: (chatId: string) => void;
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
    return { goals: { ...s.goals, [chatId]: { ...goal, rounds: goal.rounds + 1, updatedAt: Date.now() } } };
  }),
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

/** Marks an active goal blocked when the safety cap is reached, so the chat does not claim it is still running. */
export function stopGoalAtLimit(chatId: string | undefined, reason: string): void {
  if (!chatId) return;
  const goal = useGoalStore.getState().goals[chatId];
  if (!goal || goal.status !== 'active') return;
  useGoalStore.setState((s) => ({ goals: { ...s.goals, [chatId]: { ...goal, status: 'blocked', note: reason, updatedAt: Date.now() } } }));
}
