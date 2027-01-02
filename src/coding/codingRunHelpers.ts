/**
 * Helpers for one coding run (audit E02, H22): the model call with idle-stall detection and one bounded retry,
 * the shell preflight flag, and the reply builders for a stalled run and a finished run with its run report.
 */
import type { CodedFile } from './codingRole';
import type { StreamActivity } from './codingStreamDetail';
import type { FileChange } from './lineDiff';
import { CodingStallError, MODEL_STALL_MS, withBoundedRetry, withStallTimeout } from './stallGuard';
import { buildCodingRunReport, formatCodingRunReport, type CodingRunTestLog } from './runReport';

/** A write the person said no to (or did not answer). The run stops there, and the chat says what was and was not written. */
export class DeclinedWrite extends Error {}

/** A write the file layer refused (unsafe to preview, too large, or the file changed after the preview). Nothing reached disk. */
export class WriteNotSaved extends Error {}

export interface ModelCallInput {
  content: string;
  ask: (content: string, onToken?: (token: string) => void) => Promise<string>;
  activity?: StreamActivity | null;
  update?: (detail: string) => void;
}

/** Calls the model for a code change with an idle stall timer (reset on tokens) and one bounded retry. */
export function streamedModelCall({ content, ask, activity, update }: ModelCallInput): Promise<string> {
  activity?.reset();
  return withBoundedRetry('Asking the model for the change', (attempt) => withStallTimeout({
    label: attempt > 1 ? 'The model reply (retry)' : 'The model reply for the code change',
    timeoutMs: MODEL_STALL_MS,
    work: (beat) => ask(content, (token) => { beat(); activity?.push(token); }),
    onStall: (message) => update?.(message),
  }), {
    attempts: 2, baseDelayMs: 800,
    onRetry: ({ attempt, error, willRetry }) => update?.(willRetry ? `Model reply stalled on attempt ${attempt}; retrying once` : `Model call failed: ${error.message}`),
  });
}

/** True when the Windows shell is available for tests and git steps. */
export function shellCanRun(): boolean {
  try {
    return !!require('../services/tools/shellTool').shellAvailable();
  } catch {
    return false;
  }
}

export interface RunSummaryInput {
  task: string;
  startedAt: number;
  changed: FileChange[];
  checks: string[];
  tests: CodingRunTestLog[];
  preflight: string[];
  commitNote?: string;
  reviewNote?: string;
}

/** Reply after a run that stopped on a stall: the reason, files already written and the run report. */
export function stallRecoveryReply(input: RunSummaryInput & { error: CodingStallError; written: CodedFile[] }): string {
  const saved = [...new Set(input.written.map((file) => file.path))];
  const report = buildCodingRunReport({
    task: input.task, startedAt: input.startedAt, changed: input.changed, checks: input.checks, tests: input.tests,
    preflight: input.preflight, stalled: input.error.message,
  });
  const writtenText = saved.length ? ` Files written before the stop: ${saved.join(', ')}.` : ' No files were written.';
  return `Stopped: ${input.error.message}${writtenText}\n\n${formatCodingRunReport(report)}`;
}

export interface FailedRunInput {
  error: unknown;
  heldMessage: string | null;
  written: CodedFile[];
  note: (text: string) => void;
  task: string;
  startedAt: number;
  changed: () => FileChange[];
  checks: string[];
  tests: CodingRunTestLog[];
  preflight: string[];
}

/** The chat reply for a run that stopped early (held change, stall, refused write or declined write), or null to rethrow. */
export function failedCodingRunReply(input: FailedRunInput): string | null {
  const { error, heldMessage, written, note } = input;
  if (heldMessage) { note(`Stopped: ${heldMessage}`); return heldMessage; }
  if (error instanceof CodingStallError) {
    note(`Stopped: ${error.message}`);
    return stallRecoveryReply({
      task: input.task, error, written, changed: input.changed(), checks: input.checks, tests: input.tests,
      preflight: input.preflight, startedAt: input.startedAt,
    });
  }
  if (error instanceof WriteNotSaved) {
    note(`Stopped: ${error.message}`);
    return `Stopped: ${error.message}`;
  }
  if (error instanceof DeclinedWrite) {
    note(`Stopped: ${error.message} was not written, because the write was declined.`);
    const saved = [...new Set(written.map((file) => file.path))];
    const before = saved.length ? ` Written before that: ${saved.join(', ')}.` : ' Nothing was written.';
    return `Stopped: ${error.message} was not written, because the write was declined or not answered in time.${before}`;
  }
  const message = error instanceof Error ? error.message : String(error);
  if (/person stopped the agent|run was cancelled|run was cancelled by/i.test(message)) {
    const saved = [...new Set(written.map((file) => file.path))];
    const kept = saved.length ? ` Files written before the stop were kept: ${saved.join(', ')}.` : ' No files were written.';
    note(`Stopped: ${message}`);
    return `Stopped: ${message}${kept}`;
  }
  return null;
}

/** Reply after a finished run: the chat lines plus the reproducible run report. */
export function finishedRunReply(input: RunSummaryInput & { chatLines: string[] }): string {
  const report = buildCodingRunReport({
    task: input.task, startedAt: input.startedAt, changed: input.changed, checks: input.checks, tests: input.tests, preflight: input.preflight,
    ...(input.commitNote ? { commitNote: input.commitNote } : {}),
    ...(input.reviewNote ? { reviewNote: input.reviewNote } : {}),
  });
  return `${input.chatLines.join('\n')}\n\n${formatCodingRunReport(report)}`;
}
