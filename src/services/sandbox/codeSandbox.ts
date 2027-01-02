/**
 * The one owner of the code playground. The host component provides the WebView as the bridge.
 * Runs and page checks go one at a time; a run that never answers resets the playground, since a loop that
 * never yields also blocks the page's thread. Pressing Stop ends the run in progress and resets the playground.
 */
import { agentActivity, STOPPED_MESSAGE } from '../agentActivity';
import { SANDBOX_LIMITS, SandboxReply, checkPageScript, runnerScript, type CheckPageOptions, type SandboxControlReport } from './sandboxPage';

export interface SandboxBridge {
  run(script: string): void;
  /** Start the page again from nothing (after a hang or a Stop). */
  reset(): void;
}

export interface SandboxResult {
  ok: boolean;
  output: string;
  error?: string;
  /** Files a skill script created. */
  files?: Array<{ name: string; base64: string }>;
  /** Control press results when a page check exercised the page's buttons, switches and levers. */
  controls?: SandboxControlReport;
}

const READY_WAIT_MS = 12_000;
/** A page check gives the page up to 6 seconds to finish loading, so it is waited for longer than a run. */
const CHECK_WAIT_MS = 9_000;

interface PendingReply { resolve: (r: SandboxResult) => void; reject: (e: Error) => void }
interface ReadyWaiter { resolve: () => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> }

class CodeSandbox {
  private bridge: SandboxBridge | null = null;
  private ready = false;
  private readyWaiters: ReadyWaiter[] = [];
  private pending = new Map<string, PendingReply>();
  private seq = 0;
  private queue: Promise<unknown> = Promise.resolve();

  constructor() {
    agentActivity.onStop(() => this.stopAll());
  }

  attach(bridge: SandboxBridge): void {
    this.bridge = bridge;
    this.ready = false;
  }

  detach(bridge: SandboxBridge): void {
    if (this.bridge === bridge) this.bridge = null;
    this.ready = false;
  }

  /** True while a host page is attached, so callers can skip a check instead of waiting for a missing host. */
  isAttached(): boolean {
    return !!this.bridge;
  }

  /** Called by the host when the playground page has loaded. */
  pageLoaded(): void {
    this.ready = true;
    const waiters = this.readyWaiters;
    this.readyWaiters = [];
    waiters.forEach((w) => { clearTimeout(w.timer); w.resolve(); });
  }

  receive(raw: string): void {
    let reply: SandboxReply;
    try { reply = JSON.parse(raw) as SandboxReply; } catch { return; }
    if (reply.atlas !== 'sandbox' || !reply.requestId) return;
    const done = this.pending.get(reply.requestId);
    if (done) {
      this.pending.delete(reply.requestId);
      done.resolve({ ok: reply.ok === true, output: reply.output ?? '', error: reply.error, ...(reply.controls ? { controls: reply.controls } : {}) });
    }
  }

  /** Runs one program. Calls queue up, so each run starts with a clean page. */
  run(code: string, input = ''): Promise<SandboxResult> {
    if (code.length > SANDBOX_LIMITS.maxCodeChars) {
      return Promise.reject(new Error(`The code is too long (over ${SANDBOX_LIMITS.maxCodeChars} characters). Split it into smaller programs.`));
    }
    return this.enqueue((id) => runnerScript(id, code, input), SANDBOX_LIMITS.waitMs);
  }

  /**
   * Loads a web page in the playground with network access and reports its visible text and any errors. With
   * exerciseControls, it also presses and changes each visible button, switch, slider and select, and reports every
   * control that leaves the page exactly as it was.
   */
  checkPage(html: string, options: CheckPageOptions = {}): Promise<SandboxResult> {
    if (html.length > SANDBOX_LIMITS.maxPageChars) {
      return Promise.reject(new Error(`The page is too long (over ${SANDBOX_LIMITS.maxPageChars} characters).`));
    }
    return this.enqueue((id) => checkPageScript(id, html, options), CHECK_WAIT_MS + (options.exerciseControls ? 3000 : 0));
  }

  private enqueue(build: (requestId: string) => string, waitMs: number): Promise<SandboxResult> {
    const next = this.queue.then(() => this.runOne(build, waitMs));
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async runOne(build: (requestId: string) => string, waitMs: number): Promise<SandboxResult> {
    if (agentActivity.isStopped()) throw new Error(STOPPED_MESSAGE);
    await this.waitReady();
    const bridge = this.bridge;
    if (!bridge) throw new Error('The code playground is not ready yet. Try again in a moment.');
    const requestId = `s${++this.seq}`;
    return new Promise<SandboxResult>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        this.ready = false;
        bridge.reset();
        resolve({ ok: false, output: '', error: 'The code did not finish in time and was stopped. A loop may never end.' });
      }, waitMs);
      this.pending.set(requestId, {
        resolve: (r) => { clearTimeout(timer); resolve(r); },
        reject: (e) => { clearTimeout(timer); reject(e); },
      });
      bridge.run(build(requestId));
    });
  }

  /** Stop from the screen: every run waiting for a page or a reply is refused and the page starts again. */
  stop(): void {
    this.stopAll();
  }

  /** Stop: every run waiting for a reply is refused, and the playground starts again so a running loop stops. */
  private stopAll(): void {
    const waiting = [...this.pending.values()];
    const readyWaiters = this.readyWaiters;
    this.pending.clear();
    this.readyWaiters = [];
    if ((waiting.length > 0 || readyWaiters.length > 0) && this.bridge) {
      this.ready = false;
      this.bridge.reset();
    }
    waiting.forEach((p) => p.reject(new Error(STOPPED_MESSAGE)));
    readyWaiters.forEach((w) => { clearTimeout(w.timer); w.reject(new Error(STOPPED_MESSAGE)); });
  }

  private waitReady(): Promise<void> {
    if (this.ready) return Promise.resolve();
    return new Promise<void>((resolve, reject) => {
      const waiter: ReadyWaiter = {
        resolve, reject,
        timer: setTimeout(() => {
          this.readyWaiters = this.readyWaiters.filter((w) => w !== waiter);
          reject(new Error('The code playground did not start. Try again in a moment.'));
        }, READY_WAIT_MS),
      };
      this.readyWaiters.push(waiter);
    });
  }
}

export const codeSandbox = new CodeSandbox();
