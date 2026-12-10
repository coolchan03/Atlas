/**
 * Size and speed budgets for generated code. Flags a generated file over its line or character budget,
 * and a coding run over its time budget. Nothing is blocked here; the caller decides what a flag means.
 * Pure: the caller passes in the files and the measured run time.
 */
import type { CodedFile } from './codingRole';
import { lineCount, MAX_FILE_LINES } from './reviewChecklist';

export interface FileBudget {
  maxLines: number;
  maxChars: number;
}

export const DEFAULT_FILE_BUDGET: FileBudget = { maxLines: MAX_FILE_LINES, maxChars: 40_000 };

/** A coding run that took longer than this is flagged. */
export const DEFAULT_RUN_BUDGET_MS = 5 * 60 * 1000;

export interface RunTiming {
  label: string;
  durationMs: number;
}

export type BudgetFlag =
  | { kind: 'file-lines'; subject: string; actual: number; limit: number }
  | { kind: 'file-chars'; subject: string; actual: number; limit: number }
  | { kind: 'run-time'; subject: string; actual: number; limit: number };

export interface BudgetInput {
  files: CodedFile[];
  run?: RunTiming;
  fileBudget?: FileBudget;
  runBudgetMs?: number;
}

/** Checks every generated file and the run time. An empty list means every budget holds. */
export function checkBudgets(input: BudgetInput): BudgetFlag[] {
  const fileBudget = input.fileBudget ?? DEFAULT_FILE_BUDGET;
  const flags: BudgetFlag[] = [];
  for (const file of input.files) {
    const lines = lineCount(file.content);
    if (lines > fileBudget.maxLines) {
      flags.push({ kind: 'file-lines', subject: file.path, actual: lines, limit: fileBudget.maxLines });
    }
    if (file.content.length > fileBudget.maxChars) {
      flags.push({ kind: 'file-chars', subject: file.path, actual: file.content.length, limit: fileBudget.maxChars });
    }
  }
  const limitMs = input.runBudgetMs ?? DEFAULT_RUN_BUDGET_MS;
  if (input.run && input.run.durationMs > limitMs) {
    flags.push({ kind: 'run-time', subject: input.run.label, actual: input.run.durationMs, limit: limitMs });
  }
  return flags;
}
