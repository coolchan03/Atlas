/**
 * The measure step for coding runs: how long the last run took and what it wrote. The budget check (budgets.ts) reads
 * this. Kept in memory: it describes the most recent run, so it does not need to survive a restart.
 */
import { create } from 'zustand';
import type { CodedFile } from './codingRole';
import type { RunTiming } from './budgets';

export interface MeasuredRun extends RunTiming { files: CodedFile[] }

export const useCodingRunMeasure = create<{ last: MeasuredRun | null; record: (run: MeasuredRun) => void }>((set) => ({
  last: null,
  record: (run) => set({ last: run }),
}));
