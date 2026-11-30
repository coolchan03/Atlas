/**
 * The instructions the reviewers work from. They start as the ones built into Atlas (panel.ts). A person who tried a changed set on the
 * test cases and found it better (the Reviewer lab) can keep it: it is saved here, used by every audit from then on, included in
 * backups, and can be put back to the built-in ones at any time.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { REVIEWERS, type ReviewerId } from './panel';

type Systems = Partial<Record<ReviewerId, string>>;
interface State { custom: Systems; keep: (systems: Systems) => void; reset: () => void }

export const useReviewerPrompts = create<State>()(persist((set) => ({
  custom: {},
  keep: (systems) => set({ custom: systems }),
  reset: () => set({ custom: {} }),
}), { name: 'atlas-reviewer-prompts', storage: createJSONStorage(() => AsyncStorage), partialize: (s) => ({ custom: s.custom }) }));

/** The instructions in use for each reviewer: the kept ones, else the built-in ones. */
export function activeSystems(): Record<ReviewerId, string> {
  const { custom } = useReviewerPrompts.getState();
  return Object.fromEntries(REVIEWERS.map((r) => [r.id, custom[r.id]?.trim() ? custom[r.id] : r.system])) as Record<ReviewerId, string>;
}

/** The reply format the panel reads. A set of instructions that drops it would make every review fail to parse, so it is not allowed. */
const REQUIRED_FORMAT = 'VERDICT';
export const hasFormat = (text: string): boolean => text.includes(REQUIRED_FORMAT);
