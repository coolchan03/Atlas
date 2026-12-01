import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { LongJob } from './types';

export const MAX_LONG_RUNS = 20;

/** Read-only projection for screens; only service.ts writes to it. */
interface LongRunsState { jobs: LongJob[]; put: (job: LongJob) => void; remove: (id: string) => void }

/** A job left `running` when the app died has no driver any more: it is shown paused, and the person taps Resume. */
const asPaused = (job: LongJob): LongJob => job.status === 'running' ? { ...job, status: 'paused', activity: undefined, note: 'Paused when the app was closed. Tap Resume to carry on.' } : { ...job, activity: undefined };

export const useLongRuns = create<LongRunsState>()(persist((set) => ({
  jobs: [],
  put: (job) => set((s) => ({ jobs: s.jobs.some((j) => j.id === job.id) ? s.jobs.map((j) => j.id === job.id ? job : j) : [job, ...s.jobs] })),
  remove: (id) => set((s) => ({ jobs: s.jobs.filter((j) => j.id !== id) })),
}), {
  name: 'atlas-long-runs',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ jobs: s.jobs }),
  merge: (saved, current) => ({ ...current, jobs: ((saved as Partial<LongRunsState> | undefined)?.jobs ?? []).map(asPaused) }),
}));
