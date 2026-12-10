/**
 * The saved rejection rules, kept on the device across restarts. The rule logic is in rejectionRules.ts; this is only storage.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { addRejectionRule, rulesForRepo, type RejectionRule } from './rejectionRules';

interface RejectionState {
  rules: RejectionRule[];
  record: (repo: string, reason: string) => void;
}

export const useRejectionRules = create<RejectionState>()(persist((set, get) => ({
  rules: [],
  record: (repo, reason) => set({ rules: addRejectionRule(get().rules, { repo, reason, at: Date.now() }) }),
}), {
  name: 'atlas.codingRejections.v1',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ rules: s.rules }),
}));

/** Saves the person's reason for rejecting a change in a repo. An empty reason saves nothing. */
export const recordRejection = (repo: string, reason: string): void => useRejectionRules.getState().record(repo, reason);

/** The saved rule texts for a repo, oldest first. */
export const rejectionRulesFor = (repo: string): string[] => rulesForRepo(useRejectionRules.getState().rules, repo);
