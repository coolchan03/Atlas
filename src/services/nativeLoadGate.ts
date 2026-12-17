import { logIgnored } from '../utils/logIgnored';
/**
 * A JS timeout is not cancellation of native work. One process-wide gate keeps
 * a late engine initialization/cleanup from overlapping another allocation.
 * Failed native cleanup is deliberately fail-closed until the process restarts.
 */
export class NativeLoadGate {
  private recovery: Promise<void> | null = null;
  private failure: string | null = null;
  private running = false;

  assertIdle(): void {
    if (this.failure) throw new Error(this.failure);
    if (this.running) throw new Error('A native model load is already in progress.');
    if (this.recovery) throw new Error('A timed-out model is still being released. Wait for recovery or restart Atlantis.');
  }

  block(reason: string): void { this.failure = reason; }

  async run(work: () => Promise<void>, opts: { timeoutMs: number; message: string; abandon?: () => void; cleanup: () => Promise<void> }): Promise<void> {
    this.assertIdle();
    this.running = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let timedOut = false;
    const nativeWork = Promise.resolve().then(work);
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        try { opts.abandon?.(); } catch (skippedError) { /* cleanup is still mandatory */ logIgnored('nativeLoadGate.ts line 28')(skippedError); }
        reject(new Error(opts.message));
      }, opts.timeoutMs);
    });
    try {
      await Promise.race([nativeWork, deadline]);
    } catch (error) {
      if (timedOut) {
        this.recovery = nativeWork.catch(() => undefined)
          .then(opts.cleanup)
          .then(() => { this.recovery = null; }, () => {
            this.block('Native model cleanup failed. Restart Atlantis before loading another model.');
          });
      }
      throw error;
    } finally {
      this.running = false;
      if (timer !== undefined) clearTimeout(timer);
    }
  }
}
export const nativeLoadGate = new NativeLoadGate();
