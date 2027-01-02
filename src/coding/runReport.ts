/**
 * Reproducible coding run report (audit H22). Every coding task ends with a record of what changed, the checks
 * and tests that actually ran (with their outcomes), the baseline kept for undo, and the git step note when one
 * happened. It never claims a check or test ran when it did not.
 */
import { diffLines, type FileChange } from './lineDiff';

export interface CodingRunTestLog {
  command: string;
  passed: boolean;
  summary: string;
}

export interface CodingRunReport {
  task: string;
  startedAt: number;
  finishedAt: number;
  durationMs: number;
  changed: Array<{ path: string; added: number; removed: number; isNew: boolean }>;
  checks: string[];
  tests: CodingRunTestLog[];
  preflight: string[];
  commitNote?: string;
  reviewNote?: string;
  stalled?: string;
}

export interface CodingRunReportInput {
  task: string;
  startedAt: number;
  changed: FileChange[];
  checks?: string[];
  tests?: CodingRunTestLog[];
  preflight?: string[];
  commitNote?: string;
  reviewNote?: string;
  stalled?: string;
  finishedAt?: number;
}

/** What the run can and cannot rely on before it starts. Plain facts, no promises. */
export function preflightNotes(input: { workFolder?: string | null; shellAvailable: boolean }): string[] {
  const notes: string[] = [];
  notes.push(input.workFolder ? `Work folder: ${input.workFolder} (files stay inside it).` : 'Work folder: not set; files are saved in the app workspace for this project.');
  notes.push(input.shellAvailable ? 'Shell: available for tests and git steps.' : 'Shell: not available on this device, so commands, tests and git steps cannot run here.');
  return notes;
}

export function buildCodingRunReport(input: CodingRunReportInput): CodingRunReport {
  const finishedAt = input.finishedAt ?? Date.now();
  const changed = input.changed.map((change) => {
    const diff = diffLines(change.before, change.after);
    return { path: change.path, added: diff.added, removed: diff.removed, isNew: change.before === null };
  }).filter((change) => change.added > 0 || change.removed > 0 || change.isNew);
  return {
    task: input.task.trim().slice(0, 200),
    startedAt: input.startedAt,
    finishedAt,
    durationMs: Math.max(0, finishedAt - input.startedAt),
    changed,
    checks: input.checks ?? [],
    tests: input.tests ?? [],
    preflight: input.preflight ?? [],
    ...(input.commitNote ? { commitNote: input.commitNote } : {}),
    ...(input.reviewNote ? { reviewNote: input.reviewNote } : {}),
    ...(input.stalled ? { stalled: input.stalled } : {}),
  };
}

/** Plain-text report appended to the coding chat reply. */
export function formatCodingRunReport(report: CodingRunReport): string {
  const files = report.changed.length
    ? report.changed.map((c) => `${c.path}: +${c.added} -${c.removed}${c.isNew ? ' (new file)' : ''}`).join('; ')
    : 'none';
  const actions = report.changed.length
    ? report.changed.map((c) => `${c.isNew ? 'Created' : 'Modified'} ${c.path}`).join('; ')
    : 'none';
  const seconds = (report.durationMs / 1000).toFixed(1);
  const lines = [
    'Run report:',
    `File actions: ${actions}.`,
    `Changed paths: ${files}.`,
    `Checks: ${report.checks.length ? report.checks.join(' ') : 'no code check ran'}.`,
    `Tests: ${report.tests.length ? report.tests.map((t) => `${t.command}: ${t.passed ? 'passed' : 'failed'} (${t.summary})`).join('; ') : 'no tests were run in this task'}.`,
    `Git: ${report.commitNote ?? 'no git commit was made'}.`,
    `Duration: ${seconds}s. Undo and line diffs are in Agent activity.`,
  ];
  if (report.reviewNote) lines.push(`Review: ${report.reviewNote}`);
  if (report.stalled) lines.push(`Stopped by: ${report.stalled}`);
  return lines.join('\n');
}
