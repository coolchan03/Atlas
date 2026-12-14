/**
 * The latest benchmark result for each role, kept on the device so the model screen shows it after a restart.
 * The grading is in roleBenchmark.ts; this module only stores the last result and runs a measurement.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { measureRole, type BenchmarkRole, type RoleBenchmarkResult } from './roleBenchmark';

interface BenchmarkState {
  results: Partial<Record<BenchmarkRole, RoleBenchmarkResult>>;
  measuring: BenchmarkRole | null;
  measure: (role: BenchmarkRole, ask: (question: string) => Promise<string>, modelId?: string | null) => Promise<RoleBenchmarkResult>;
}

export const useRoleBenchmarks = create<BenchmarkState>()(persist((set) => ({
  results: {},
  measuring: null,
  measure: async (role, ask, modelId) => {
    set({ measuring: role });
    try {
      const measured = await measureRole(role, ask);
      const result = modelId ? { ...measured, modelId } : measured;
      set((s) => ({ results: { ...s.results, [role]: result } }));
      return result;
    } finally {
      set({ measuring: null });
    }
  },
}), {
  name: 'atlas.roleBenchmarks.v1',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ results: s.results }),
}));
