/**
 * Stall detection and bounded retry for coding runs (audit E02). A coding task used to wait on a stalled model call
 * for minutes with no progress. A model call now has an idle timer that resets on every streamed token: if no token
 * arrives in time the call fails with a precise CodingStallError, is retried once with a short backoff, and the
 * run stops with a recoverable message while keeping files that were already written.
 */

export const MODEL_STALL_MS = 120_000;

/** A model or tool phase stopped responding, or a bounded retry ran out. Work already saved is kept. */
export class CodingStallError extends Error {
  phase: string;

  constructor(message: string, phase: string) {
    super(message);
    this.name = 'CodingStallError';
    this.phase = phase;
  }
}

export interface StallGuard {
  phase: string;
  startedAt: number;
  lastProgressAt: number;
  enter: (phase: string) => void;
  beat: () => void;
  describe: (now?: number) => string;
}

/** Tracks the current phase and the last sign of progress, so a stuck run can say exactly where it stopped. */
export function createStallGuard(options: { now?: () => number } = {}): StallGuard {
  const now = options.now ?? (() => Date.now());
  const guard: StallGuard = {
    phase: 'starting',
    startedAt: now(),
    lastProgressAt: now(),
    enter: (phase) => { guard.phase = phase; guard.startedAt = now(); guard.lastProgressAt = now(); },
    beat: () => { guard.lastProgressAt = now(); },
    describe: (at) => {
      const current = at ?? now();
      const idle = Math.max(0, Math.round((current - guard.lastProgressAt) / 1000));
      const total = Math.max(0, Math.round((current - guard.startedAt) / 1000));
      return `Phase "${guard.phase}" has run ${total}s with no progress for ${idle}s.`;
    },
  };
  return guard;
}

export interface StallTimeoutOptions<T> {
  label: string;
  timeoutMs?: number;
  /** `beat` resets the idle timer: call it on every streamed token or tool progress. */
  work: (beat: () => void) => Promise<T>;
  onStall?: (message: string) => void;
  guard?: StallGuard;
}

function stallMessage(label: string, timeoutMs: number, guard?: StallGuard): string {
  const seconds = Math.max(1, Math.round(timeoutMs / 1000));
  const where = guard ? ` ${guard.describe()}` : '';
  return `${label} stalled: no progress for ${seconds} seconds.${where} The model may be busy or the task too large. Files already written are kept; try again or split the task.`;
}

/** Runs work with an idle timeout that resets whenever `beat()` is called. */
export async function withStallTimeout<T>({ label, timeoutMs = MODEL_STALL_MS, work, onStall, guard }: StallTimeoutOptions<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let done = false;
  let rejectTimeout: ((error: Error) => void) | undefined;
  const timeout = new Promise<never>((_, reject) => { rejectTimeout = (error: Error) => reject(error); });
  const fail = () => {
    if (done) return;
    const message = stallMessage(label, timeoutMs, guard);
    onStall?.(message);
    rejectTimeout?.(new CodingStallError(message, label));
  };
  const arm = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(fail, timeoutMs);
  };
  const beat = () => {
    if (done) return;
    guard?.beat();
    arm();
  };
  arm();
  try {
    return await Promise.race([work(beat), timeout]);
  } finally {
    done = true;
    if (timer) clearTimeout(timer);
  }
}

export interface RetryOptions {
  attempts?: number;
  baseDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
  onRetry?: (info: { attempt: number; error: Error; willRetry: boolean; waitMs: number }) => void;
  isRetryable?: (error: Error) => boolean;
}

/** Only temporary failures are retried: stalls, timeouts, busy models, network and rate limits. Refusals and bad arguments are not. */
export function isRetryableModelError(error: Error): boolean {
  if (/declined|not allowed|schema|invalid|no file list|no files|stopped the agent|cancelled|aborted/i.test(error.message)) return false;
  return /stalled|timed? ?out|timeout|busy|temporar|rate limit|429|503|network|did not (answer|reply|finish)|try again/i.test(error.message);
}

/** Runs work with a small bounded retry and backoff. A final temporary failure becomes a clear CodingStallError. */
export async function withBoundedRetry<T>(label: string, work: (attempt: number) => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const attempts = Math.max(1, Math.round(options.attempts ?? 2));
  const baseDelayMs = Math.max(0, options.baseDelayMs ?? 800);
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const retryable = options.isRetryable ?? isRetryableModelError;
  let lastError: Error = new Error('unknown error');
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await work(attempt);
    } catch (error) {
      const failure = error instanceof Error ? error : new Error(String(error));
      lastError = failure;
      const canRetry = attempt < attempts && retryable(failure);
      const waitMs = canRetry ? baseDelayMs * attempt : 0;
      options.onRetry?.({ attempt, error: failure, willRetry: canRetry, waitMs });
      if (!canRetry) break;
      if (waitMs > 0) await sleep(waitMs);
    }
  }
  if (lastError instanceof CodingStallError) throw lastError;
  if (retryable(lastError)) {
    throw new CodingStallError(`${label} failed after ${attempts} attempt(s): ${lastError.message}. Files already written are kept; check the model or try a smaller task.`, label);
  }
  throw lastError;
}
