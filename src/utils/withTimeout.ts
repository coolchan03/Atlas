/** Thrown when something took longer than allowed. */
export class TimeoutError extends Error {
  constructor(public readonly what: string, public readonly ms: number) {
    super(`${what} took longer than ${Math.round(ms / 1000)} seconds and was stopped.`);
    this.name = 'TimeoutError';
  }
}

/**
 * Settles with `promise`, or rejects with a TimeoutError after `ms`. A promise itself cannot be cancelled from here, so pass
 * `{ what, onTimeout }` (for example `() => controller.abort()`) to tell the work to stop; work that honours an AbortSignal then really ends,
 * and anything that still finishes late must check the signal before it writes.
 */
export function withTimeout<T>(promise: Promise<T>, ms: number, label: string | { what: string; onTimeout?: () => void }): Promise<T> {
  const { what, onTimeout } = typeof label === 'string' ? { what: label, onTimeout: undefined } : label;
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => { try { onTimeout?.(); } finally { reject(new TimeoutError(what, ms)); } }, ms);
    promise.then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); },
    );
  });
}

export interface IdleTimeoutOptions {
  what: string;
  /** Called when time runs out, to tell the work to stop. */
  onTimeout?: () => void;
  /** The work is still moving while this value changes. A new value extends the time by the idle limit. */
  progress?: () => string | number;
  /** Longest the work may take in total, even while it keeps moving. Defaults to idleMs * 2. */
  maxMs?: number;
  /** How often to look for progress. Defaults to 1000 ms. */
  pollMs?: number;
}

/**
 * Like withTimeout, but a long job that keeps showing progress (new steps, files or notes) is not stopped at the idle
 * limit. It ends when nothing changes for `idleMs`, or at `maxMs` in total. A promise cannot be cancelled from here, so
 * pass `onTimeout` (for example `() => controller.abort()`).
 */
export function withIdleTimeout<T>(promise: Promise<T>, idleMs: number, opts: IdleTimeoutOptions): Promise<T> {
  const { what, onTimeout, progress, maxMs = idleMs * 2, pollMs = 1000 } = opts;
  return new Promise<T>((resolve, reject) => {
    const started = Date.now();
    const hardDeadline = started + maxMs;
    let lastProgress = progress ? progress() : 0;
    let idleDeadline = Math.min(started + idleMs, hardDeadline);
    let done = false;
    const finish = (fn: () => void) => {
      if (done) return;
      done = true;
      clearInterval(timer);
      fn();
    };
    const timer = setInterval(() => {
      const now = Date.now();
      if (progress) {
        const value = progress();
        if (value !== lastProgress) {
          lastProgress = value;
          idleDeadline = Math.min(now + idleMs, hardDeadline);
        }
      }
      if (now < idleDeadline && now < hardDeadline) return;
      finish(() => {
        try { onTimeout?.(); } finally {
          reject(new TimeoutError(what, now >= hardDeadline ? maxMs : idleMs));
        }
      });
    }, pollMs);
    promise.then(
      (v) => finish(() => resolve(v)),
      (e) => finish(() => reject(e)),
    );
  });
}
