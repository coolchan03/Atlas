/**
 * Graded checks per model and role: groups an agent's lab runs by the model that answered and reports how each model did
 * on the checks it was graded on. Runs that were never graded are counted but do not change the average. Pure.
 */
import type { LabRun } from './agentLab';

export interface GradeRow {
  /** The role the runs were made for (the agent's name). */
  role: string;
  /** The model id recorded with each run. */
  model: string;
  /** Every run for this model, graded or not. */
  runs: number;
  /** Runs that have a score. */
  graded: number;
  /** Mean score over graded runs, 0 to 1. Null when nothing was graded. */
  average: number | null;
}

/** One row per model, sorted by model id so the table keeps its order between renders. */
export function summarizeGrades(runs: LabRun[], role: string): GradeRow[] {
  const byModel = new Map<string, { runs: number; graded: number; total: number }>();
  for (const run of runs) {
    const acc = byModel.get(run.model) ?? { runs: 0, graded: 0, total: 0 };
    acc.runs += 1;
    if (run.score !== null) {
      acc.graded += 1;
      acc.total += run.score;
    }
    byModel.set(run.model, acc);
  }
  return [...byModel.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([model, acc]) => ({
      role,
      model,
      runs: acc.runs,
      graded: acc.graded,
      average: acc.graded ? acc.total / acc.graded : null,
    }));
}

/** The percentage text for a row, or "Not graded" when no run has a score. */
export const gradeText = (row: GradeRow): string =>
  row.average === null ? 'Not graded' : `${Math.round(row.average * 100)}% over ${row.graded} graded of ${row.runs}`;
