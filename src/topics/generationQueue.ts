import { logIgnored } from '../utils/logIgnored';
/**
 * One lesson is written at a time, because the phone runs one model. A lesson someone is waiting for goes before one being prepared
 * ahead of time, and a lesson already queued or being written is never written twice: asking for it again returns the same result
 * (and moves it up if it was only being prepared). Pure of any screen or model.
 *
 * Work is bounded: a job that runs longer than its limit is abandoned (its `onAbort` stops the model) and the next job starts, and a job
 * can be cancelled while queued or running. A late result from an abandoned job is ignored, so it can never release the slot twice.
 */
const DEFAULT_JOB_LIMIT_MS = 8 * 60 * 1000;

const keepAwake = (on: boolean): void => {
  try {
    const power = require('../atlasTools/runtimePower');
    if (on) power.holdScreenAwake('lesson-writing'); else power.releaseScreenAwake('lesson-writing');
  } catch (skippedError) { /* the screen setting is not part of the queue */ logIgnored('generationQueue.ts line 15')(skippedError); }
};

export type JobPhase = 'waiting' | 'writing';
/** Given to the work so an abandoned job can see it and stop: after a Stop or a time-out it must not call the model again or save anything. */
export interface JobControl { cancelled: () => boolean; prefetch: () => boolean }
interface Job<T = unknown> {
  key: string;
  priority: number;
  run: (ctl: JobControl) => Promise<T>;
  promise: Promise<T>;
  resolve: (v: T) => void;
  reject: (e: unknown) => void;
  limitMs: number;
  onAbort?: () => void | Promise<unknown>;
  phase: JobPhase;
  abandoned: boolean;
  settled: boolean;
  prefetch: boolean;
  timer?: ReturnType<typeof setTimeout>;
}

const pending: Job[] = [];
const known = new Map<string, Job>();
const listeners = new Set<() => void>();
let current: Job | null = null;

const changed = () => listeners.forEach((l) => { try { l(); } catch (skippedError) { /* a listener must not stop the queue */ logIgnored('generationQueue.ts line 41')(skippedError); } });
/** Calls `listener` whenever a job is queued, starts, or ends. Returns the way to stop listening. */
export function subscribe(listener: () => void): () => void { listeners.add(listener); return () => { listeners.delete(listener); }; }
/** Where a lesson is: waiting in the queue, being written, or not in the queue at all. */
export function phaseOf(key: string): JobPhase | undefined { return known.get(key)?.phase; }

function settle(job: Job, how: () => void, afterAbort?: Promise<unknown>): void {
  if (job.settled) return;
  job.settled = true;
  if (job.timer) clearTimeout(job.timer);
  known.delete(job.key);
  how();
  // The slot is handed to the next job only once the model has really stopped, so two generations never share the single on-device model.
  const release = () => { if (current === job) { current = null; keepAwake(false); } changed(); pump(); };
  if (afterAbort) void afterAbort.then(release, release); else release();
}

/** Stops the model for an abandoned job and returns the promise of it being stopped. */
function abandon(job: Job): Promise<unknown> | undefined {
  job.abandoned = true;
  try { return Promise.resolve(job.onAbort?.()).catch(() => undefined); } catch { return undefined; }
}

function pump(): void {
  if (current || !pending.length) return;
  // Highest priority first; among equals, the one asked for first.
  let best = 0;
  pending.forEach((j, i) => { if (j.priority > pending[best].priority) best = i; });
  const [job] = pending.splice(best, 1);
  current = job;
  job.phase = 'writing';
  keepAwake(true); // the screen stays on for the whole lesson: finding passages, loading the model, every call
  // The job is forgotten before its result is handed over, so asking for the same lesson again afterwards writes it again.
  if (job.limitMs > 0 && Number.isFinite(job.limitMs)) {
    job.timer = setTimeout(() => {
      if (job.settled) return;
      settle(job, () => job.reject(new Error('This took too long and was stopped. Try again, or use a smaller model.')), abandon(job));
    }, job.limitMs);
    (job.timer as { unref?: () => void }).unref?.();
  }
  changed();
  let started: Promise<unknown>;
  try { started = job.run({ cancelled: () => job.abandoned, prefetch: () => job.prefetch }); } catch (e) { started = Promise.reject(e); }
  started.then((v) => settle(job, () => job.resolve(v)), (e) => settle(job, () => job.reject(e)));
}

/** Queues work under a key. `priority` 1 is a lesson the person is waiting for; 0 is one prepared ahead. */
type Options = { priority: number; limitMs?: number; onAbort?: () => void | Promise<unknown>; prefetch?: boolean };
export function enqueue<T>(key: string, run: (ctl: JobControl) => Promise<T>, how: number | Options): Promise<T> {
  const { priority, limitMs, onAbort, prefetch } = typeof how === 'number' ? { priority: how } as Options : how;
  const existing = known.get(key) as Job<T> | undefined;
  if (existing) {
    if (priority > existing.priority) {
      existing.priority = priority;
      if (priority > 0) existing.prefetch = false; // someone is waiting for it now
    }
    return existing.promise;
  }
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  const job: Job<T> = { key, priority, run, promise, resolve, reject, limitMs: limitMs ?? DEFAULT_JOB_LIMIT_MS, onAbort, phase: 'waiting', settled: false, abandoned: false, prefetch: prefetch === true };
  known.set(key, job as Job);
  pending.push(job as Job);
  changed();
  pump();
  return promise;
}

function cancelJob(job: Job, reason: string): void {
  const at = pending.indexOf(job);
  if (at >= 0) { pending.splice(at, 1); job.abandoned = true; settle(job, () => job.reject(new Error(reason))); return; }
  settle(job, () => job.reject(new Error(reason)), abandon(job));
}

/** Stops work under a key: a queued one is dropped, a running one is abandoned (and its model stopped). Returns false when nothing was queued under it. */
export function cancel(key: string, reason = 'Stopped.'): boolean {
  const job = known.get(key);
  if (!job) return false;
  cancelJob(job, reason);
  return true;
}

/** Stops ahead-of-time writing queued under `prefix` that nobody has asked for yet. Returns how many jobs were stopped. */
export function cancelPrefetch(prefix: string): number {
  let stopped = 0;
  for (const job of [...known.values()]) {
    if (!job.prefetch || !job.key.startsWith(prefix)) continue;
    cancelJob(job, 'Stopped.');
    stopped += 1;
  }
  return stopped;
}

/** True while anything is being written or waiting to be. */
export const busy = (): boolean => current !== null || pending.length > 0;
/** True when a lesson someone is waiting for is queued or being written. */
export const personWaiting = (): boolean => [...known.values()].some((j) => j.priority > 0);
