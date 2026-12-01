import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { longRunStorage, readLongRunCopies } from './encryptedStorage';
import type { LongJob } from './types';

export const MAX_LONG_RUNS = 20;
const STORAGE_KEY = 'atlas-long-runs';

/** Read-only projection for screens; only service.ts writes to it. */
interface LongRunsState { jobs: LongJob[]; put: (job: LongJob) => void; remove: (id: string) => void }

/** A job left `running` when the app died has no driver any more: it is shown paused, and the person taps Resume. */
const asPaused = (job: LongJob): LongJob => job.status === 'running' ? { ...job, status: 'paused', activity: undefined, note: 'Paused when the app was closed. Tap Resume to carry on.' } : { ...job, activity: undefined };

export const useLongRuns = create<LongRunsState>()(persist((set) => ({
  jobs: [],
  put: (job) => set((s) => ({ jobs: s.jobs.some((j) => j.id === job.id) ? s.jobs.map((j) => j.id === job.id ? job : j) : [job, ...s.jobs] })),
  remove: (id) => set((s) => ({ jobs: s.jobs.filter((j) => j.id !== id) })),
}), {
  name: STORAGE_KEY,
  storage: createJSONStorage(() => longRunStorage),
  partialize: (s) => ({ jobs: s.jobs }),
  merge: (saved, current) => ({ ...current, jobs: ((saved as Partial<LongRunsState> | undefined)?.jobs ?? []).map(asPaused) }),
}));

/** Device encryption is not the individual project/chat PIN. Refuse PIN protection while independent copies exist. */
export async function assertNoLongRunCopies(id: string, kind: 'chat' | 'project'): Promise<void> {
  const matches = (j: LongJob) => kind === 'chat' ? j.conversationId === id : j.sourceProjectIds?.includes(id);
  // Check both the live store and disk, including protection requests before hydration.
  const saved = await readLongRunCopies(STORAGE_KEY);
  const persisted = saved.flatMap(value => JSON.parse(value)?.state?.jobs ?? []);
  if (useLongRuns.getState().jobs.some(matches) || persisted.some(matches)) {
    throw new Error('Long Run keeps separate task records and may have exported reports. Remove the associated Long Run and secure any exported reports before applying PIN protection.');
  }
}
