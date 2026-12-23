/**
 * Shared task lifecycle adapter (audit H30).
 *
 * Chat turns, team runs, role runs and scheduled tasks each use their own status words. This module maps them onto the
 * canonical ledger statuses (`src/execution/types.ts`) and gives one set of transition, pause, retry and plain-language
 * rules, so a Work center or a progress card can show every job the same way.
 */
import type { JobStatus } from '../../execution/types';
import type { ExecutionPath } from './permission';

export type CanonicalTaskStatus = JobStatus;
export type TaskEvent =
  | 'start' | 'request_approval' | 'approve' | 'deny' | 'decision_timeout'
  | 'pause' | 'resume' | 'stop' | 'fail' | 'block' | 'complete' | 'retry';

export const TERMINAL_STATUSES: readonly CanonicalTaskStatus[] = ['done', 'failed', 'stopped'];
export const ACTIVE_STATUSES: readonly CanonicalTaskStatus[] = ['queued', 'running'];
export const WAITING_STATUSES: readonly CanonicalTaskStatus[] = ['waiting_approval', 'paused', 'blocked'];
const CANONICAL: readonly CanonicalTaskStatus[] = ['queued', 'running', 'waiting_approval', 'paused', 'done', 'failed', 'stopped', 'blocked'];

/** Legacy words used by the four paths, mapped to one meaning. Anything unrecognised becomes `blocked` (never silently "running"). */
const STATUS_ALIASES: Record<string, CanonicalTaskStatus> = {
  idle: 'queued', new: 'queued', pending: 'queued', created: 'queued', scheduled: 'queued',
  thinking: 'running', working: 'running', in_progress: 'running', active: 'running', started: 'running',
  awaiting_permission: 'waiting_approval', awaiting_approval: 'waiting_approval', waiting: 'waiting_approval',
  waiting_for_person: 'waiting_approval', needs_approval: 'waiting_approval', pending_approval: 'waiting_approval',
  completed: 'done', complete: 'done', success: 'done', succeeded: 'done', finished: 'done', ok: 'done',
  error: 'failed', failure: 'failed', crashed: 'failed', timed_out: 'failed',
  cancelled: 'stopped', canceled: 'stopped', aborted: 'stopped', interrupted: 'paused',
  needs_attention: 'blocked', missed: 'blocked', skipped: 'blocked',
};

/** The canonical status for a status word from any path. Empty means "not started"; an unknown word means blocked. */
export function mapTaskStatus(_path: ExecutionPath, rawStatus: string | null | undefined): CanonicalTaskStatus {
  const raw = String(rawStatus ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!raw) return 'queued';
  if ((CANONICAL as readonly string[]).includes(raw)) return raw as CanonicalTaskStatus;
  return STATUS_ALIASES[raw] ?? 'blocked';
}

const TRANSITIONS: Record<CanonicalTaskStatus, readonly CanonicalTaskStatus[]> = {
  queued: ['queued', 'running', 'waiting_approval', 'paused', 'blocked', 'failed', 'stopped'],
  running: ['running', 'waiting_approval', 'paused', 'blocked', 'done', 'failed', 'stopped'],
  waiting_approval: ['waiting_approval', 'running', 'paused', 'blocked', 'failed', 'stopped'],
  paused: ['queued', 'running', 'blocked', 'failed', 'stopped'],
  blocked: ['queued', 'running', 'waiting_approval', 'paused', 'failed', 'stopped'],
  failed: ['queued'],
  stopped: ['queued'],
  done: [],
};

export const canTransition = (from: CanonicalTaskStatus, to: CanonicalTaskStatus): boolean =>
  TRANSITIONS[from].includes(to);

/** Allowed moves for each event, keyed by the status before the event. A missing pair means the event does not fit. */
const NEXT_BY_EVENT: Record<TaskEvent, Partial<Record<CanonicalTaskStatus, CanonicalTaskStatus>>> = {
  start: { queued: 'running', blocked: 'running', paused: 'running', running: 'running' },
  request_approval: { queued: 'waiting_approval', running: 'waiting_approval' },
  approve: { waiting_approval: 'running' },
  deny: { waiting_approval: 'stopped' },
  decision_timeout: { waiting_approval: 'blocked' },
  pause: { queued: 'paused', running: 'paused', waiting_approval: 'paused', blocked: 'paused' },
  resume: { paused: 'running' },
  stop: { queued: 'stopped', running: 'stopped', waiting_approval: 'stopped', paused: 'stopped', blocked: 'stopped' },
  fail: { queued: 'failed', running: 'failed', waiting_approval: 'failed', paused: 'failed', blocked: 'failed' },
  block: { queued: 'blocked', running: 'blocked', waiting_approval: 'blocked' },
  complete: { running: 'done' },
  retry: { failed: 'queued', stopped: 'queued', blocked: 'queued' },
};

/** The status after one task event, or null when that event does not fit the current status. */
export function nextTaskStatus(from: CanonicalTaskStatus, event: TaskEvent): CanonicalTaskStatus | null {
  return NEXT_BY_EVENT[event]?.[from] ?? null;
}

export const isTerminal = (status: CanonicalTaskStatus): boolean => TERMINAL_STATUSES.includes(status);
export const isActive = (status: CanonicalTaskStatus): boolean => ACTIVE_STATUSES.includes(status);
export const isWaitingOnPerson = (status: CanonicalTaskStatus): boolean => status === 'waiting_approval';
export const canPauseTask = (status: CanonicalTaskStatus): boolean => nextTaskStatus(status, 'pause') !== null;
export const canRetryTask = (status: CanonicalTaskStatus): boolean => nextTaskStatus(status, 'retry') !== null;

const LABELS: Record<CanonicalTaskStatus, string> = {
  queued: 'Waiting to start',
  running: 'Running',
  waiting_approval: 'Waiting for your permission',
  paused: 'Paused',
  done: 'Done',
  failed: 'Failed',
  stopped: 'Stopped',
  blocked: 'Blocked - needs attention',
};

export const describeTaskStatus = (status: CanonicalTaskStatus): string => LABELS[status];

/** One task record with the same fields from any path, ready for the Work center. */
export interface SharedTaskInput {
  id: string;
  title: string;
  path: ExecutionPath;
  /** Status word as the path reports it. */
  rawStatus: string | null | undefined;
  /** Where the work is: chat id, team run, role task or schedule id. */
  owner?: string;
  updatedAt?: number;
  checkpoint?: string | null;
  detail?: string;
}

export interface SharedTask {
  readonly id: string;
  readonly title: string;
  readonly path: ExecutionPath;
  readonly status: CanonicalTaskStatus;
  readonly statusLabel: string;
  readonly owner: string | null;
  readonly updatedAt: number | null;
  readonly checkpoint: string | null;
  readonly detail: string | null;
  readonly active: boolean;
  readonly terminal: boolean;
  readonly waitingOnPerson: boolean;
  readonly canPause: boolean;
  readonly canRetry: boolean;
}

/** Normalises a task from any path into one shape. Two paths with the same meaning give the same task fields. */
export function sharedTask(input: SharedTaskInput): SharedTask {
  const status = mapTaskStatus(input.path, input.rawStatus);
  return Object.freeze({
    id: input.id,
    title: input.title,
    path: input.path,
    status,
    statusLabel: describeTaskStatus(status),
    owner: input.owner ?? null,
    updatedAt: typeof input.updatedAt === 'number' ? input.updatedAt : null,
    checkpoint: input.checkpoint ?? null,
    detail: input.detail ?? null,
    active: isActive(status),
    terminal: isTerminal(status),
    waitingOnPerson: isWaitingOnPerson(status),
    canPause: canPauseTask(status),
    canRetry: canRetryTask(status),
  });
}
