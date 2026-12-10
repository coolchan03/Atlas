/**
 * Named sets of playground test cases, kept on the phone so the model can re-run them after it changes its code.
 * A suite is saved with run_code (save_as) and run again with run_code (suite).
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface SuiteCase { name: string; code: string; input: string }

export const MAX_SUITES = 20;
export const MAX_SUITE_NAME = 40;

interface State {
  suites: Record<string, SuiteCase[]>;
  save: (name: string, cases: SuiteCase[]) => void;
  remove: (name: string) => void;
}

export const useTestSuites = create<State>()(persist((set) => ({
  suites: {},
  save: (name, cases) => set((s) => ({ suites: { ...s.suites, [name]: cases } })),
  remove: (name) => set((s) => {
    const next = { ...s.suites };
    delete next[name];
    return { suites: next };
  }),
}), {
  name: 'atlas-test-suites',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ suites: s.suites }),
}));

/** The saved suite under this name, or null. Names ignore case and spacing at the ends. */
export function findSuite(name: string): SuiteCase[] | null {
  const key = name.trim();
  return useTestSuites.getState().suites[key] ?? null;
}

/** Saves a suite. Refused when it would be the twenty-first one. */
export function saveSuite(name: string, cases: SuiteCase[]): string | null {
  const key = name.trim().slice(0, MAX_SUITE_NAME);
  if (!key) return 'Give the suite a name.';
  const suites = useTestSuites.getState().suites;
  if (!(key in suites) && Object.keys(suites).length >= MAX_SUITES) return `There are already ${MAX_SUITES} saved suites. Use an existing name to replace one.`;
  useTestSuites.getState().save(key, cases);
  return null;
}
