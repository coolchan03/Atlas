/**
 * The one owner of the code playground. The host component provides the WebView as the bridge.
 * Runs go one at a time; a run that never answers resets the playground, since a loop that
 * never yields also blocks the page's thread.
 */
import { SANDBOX_LIMITS, SandboxReply, runnerScript } from './sandboxPage';

export interface SandboxBridge {
  run(script: string): void;
  /** Start the page again from nothing (after a hang). */
  reset(): void;
}

export interface SandboxResult {
  ok: boolean;
  output: string;
  error?: string;
}

const READY_WAIT_MS = 8_000;

class CodeSandbox {
  private bridge: SandboxBridge | null = null;
  private ready = false;
  private readyWaiters: Array<() => void> = [];
  private pending = new Map<string, (reply: SandboxReply) => void>();
  private seq = 0;
  private queue: Promise<unknown> = Promise.resolve();

  attach(bridge: SandboxBridge): void {
    this.bridge = bridge;
    this.ready = false;
  }

  detach(bridge: SandboxBridge): void {
    if (this.bridge === bridge) this.bridge = null;
    this.ready = false;
  }

  /** Called by the host when the playground page has loaded. */
  pageLoaded(): void {
    this.ready = true;
    const waiters = this.readyWaiters;
    this.readyWaiters = [];
    waiters.forEach((w) => w());
  }

  receive(raw: string): void {
    let reply: SandboxReply;
    try { reply = JSON.parse(raw) as SandboxReply; } catch { return; }
    if (reply.atlas !== 'sandbox' || !reply.requestId) return;
    const done = this.pending.get(reply.requestId);
    if (done) {
      this.pending.delete(reply.requestId);
      done(reply);
    }
  }

  /** Runs one program. Calls queue up, so each run starts with a clean page. */
  run(code: string, input = ''): Promise<SandboxResult> {
    if (code.length > SANDBOX_LIMITS.maxCodeChars) {
      return Promise.reject(new Error(`The code is too long (over ${SANDBOX_LIMITS.maxCodeChars} characters). Split it into smaller programs.`));
    }
    const next = this.queue.then(() => this.runOne(code, input));
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async runOne(code: string, input: string): Promise<SandboxResult> {
    await this.waitReady();
    const bridge = this.bridge;
    if (!bridge) throw new Error('The code playground is not ready yet. Try again in a moment.');
    const requestId = `s${++this.seq}`;
    return new Promise<SandboxResult>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        this.ready = false;
        bridge.reset();
        resolve({ ok: false, output: '', error: 'The code did not finish in time and was stopped. A loop may never end.' });
      }, SANDBOX_LIMITS.waitMs);
      this.pending.set(requestId, (reply) => {
        clearTimeout(timer);
        resolve({ ok: reply.ok === true, output: reply.output ?? '', error: reply.error });
      });
      bridge.run(runnerScript(requestId, code, input));
    });
  }

  private waitReady(): Promise<void> {
    if (this.ready) return Promise.resolve();
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.readyWaiters = this.readyWaiters.filter((w) => w !== done);
        reject(new Error('The code playground did not start. Try again in a moment.'));
      }, READY_WAIT_MS);
      const done = () => { clearTimeout(timer); resolve(); };
      this.readyWaiters.push(done);
    });
  }
}

export const codeSandbox = new CodeSandbox();
