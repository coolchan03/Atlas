import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { recordWeek, upsertIssue, type CoreIssue } from '../services/therapy/therapyMemory';

/** The counselor's memory across weeks: core issues with weekly ratings, and when the last weekly session started. */
interface TherapyState {
  issues: CoreIssue[];
  lastStartedAt: number | null;
  addIssue: (theme: string, note: string) => void;
  rate: (id: string, score: number) => void;
  markStarted: (now?: number) => void;
}

export const useTherapyStore = create<TherapyState>()(persist((set, get) => ({
  issues: [],
  lastStartedAt: null,
  addIssue: (theme, note) => set({ issues: upsertIssue(get().issues, { theme, note }) }),
  rate: (id, score) => set({ issues: recordWeek(get().issues, { id, score }) }),
  markStarted: (now = Date.now()) => set({ lastStartedAt: now }),
}), {
  name: 'atlas-therapy-memory',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: s => ({ issues: s.issues, lastStartedAt: s.lastStartedAt }),
  merge: (saved, current) => {
    const v = (saved ?? {}) as Partial<TherapyState>;
    return { ...current, issues: Array.isArray(v.issues) ? v.issues : [], lastStartedAt: typeof v.lastStartedAt === 'number' ? v.lastStartedAt : null };
  },
}));
