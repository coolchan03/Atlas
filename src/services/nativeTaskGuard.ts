/**
 * Single-flight guard for native tasks that must never overlap (model inference, microphone recording).
 * Gives callers a typed error code (busy, cancelled, timeout), a cancellation signal, and a timeout that
 * releases the lease even when a native call ignores cancellation. A late completion from an old lease
 * can never release a newer one.
 */
export type NativeTaskCode = 'busy' | 'cancelled' | 'timeout';

export class NativeTaskError extends Error {
  readonly code: NativeTaskCode;
  readonly resource: string;
  constructor(resource: string, code: NativeTaskCode, message: string) {
    super(message);
    this.name = 'NativeTaskError';
    this.code = code;
    this.resource = resource;
  }
}

export interface NativeTaskOptions<T> {
  owner: string;
  task: (signal: AbortSignal) => Promise<T>;
  timeoutMs?: number;
  /** Called when a timeout or cancel must stop the native work (best effort). */
  onCancel?: () => void;
}

interface ActiveTask {
  lease: number;
  owner: string;
  controller: AbortController;
  abortWith: (error: Error) => void;
}

class NativeTaskGuard {
  private readonly active = new Map<string, ActiveTask>();
  private nextLease = 0;

  isBusy(resource: string): boolean { return this.active.has(resource); }

  activeOwner(resource: string): string | null { return this.active.get(resource)?.owner ?? null; }

  run<T>(resource: string, options: NativeTaskOptions<T>): Promise<T> {
    const existing = this.active.get(resource);
    if (existing) {
      return Promise.reject(new NativeTaskError(resource, 'busy',
        `The ${resource} task is already running (${existing.owner}). Wait for it to finish or stop it first.`));
    }
    const lease = ++this.nextLease;
    const controller = new AbortController();
    let rejectAbort!: (error: Error) => void;
    const aborted = new Promise<never>((_, reject) => { rejectAbort = reject; });
    const entry: ActiveTask = {
      lease, owner: options.owner, controller,
      abortWith: (error) => { if (!controller.signal.aborted) controller.abort(); rejectAbort(error); },
    };
    this.active.set(resource, entry);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const release = () => {
      if (timer) clearTimeout(timer);
      if (this.active.get(resource)?.lease === lease) this.active.delete(resource);
    };
    if (options.timeoutMs !== undefined && options.timeoutMs > 0) {
      timer = setTimeout(() => {
        if (this.active.get(resource)?.lease !== lease) return;
        try { options.onCancel?.(); } catch { /* cancel is best effort */ }
        entry.abortWith(new NativeTaskError(resource, 'timeout', `The ${resource} task timed out after ${options.timeoutMs} ms.`));
        this.active.delete(resource);
      }, options.timeoutMs);
    }
    return new Promise<T>((resolve, reject) => {
      let settled = false;
      const finish = (fn: () => void) => { if (settled) return; settled = true; release(); fn(); };
      aborted.catch((error: Error) => finish(() => reject(error)));
      options.task(controller.signal).then(
        (value) => finish(() => resolve(value)),
        (error) => finish(() => reject(error)),
      );
    });
  }

  /** Cancels the active task for a resource (if any) and releases the lease. */
  cancel(resource: string, message = 'The task was cancelled.'): boolean {
    const entry = this.active.get(resource);
    if (!entry) return false;
    this.active.delete(resource);
    try { entry.abortWith(new NativeTaskError(resource, 'cancelled', message)); } catch { /* already settled */ }
    return true;
  }

  /** Test helper: forget every active lease. */
  reset(): void {
    for (const entry of this.active.values()) {
      try { entry.abortWith(new NativeTaskError('test', 'cancelled', 'reset')); } catch { /* ignore */ }
    }
    this.active.clear();
  }
}

export const nativeTasks = new NativeTaskGuard();
