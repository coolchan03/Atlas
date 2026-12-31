/**
 * Runs Python on the phone. The page that runs it is Pyodide inside a hidden web view, and the host component (PythonSandboxHost)
 * shows the current program's page. One program runs at a time. The first run downloads the engine, so it gets a longer wait.
 * Stop ends the run in progress.
 */
import { agentActivity, STOPPED_MESSAGE } from '../agentActivity';
import { pyodidePage, PYTHON_OUTPUT_LIMIT } from './pyodidePage';
import { SANDBOX_LIMITS } from './sandboxPage';
import type { SandboxResult } from './codeSandbox';
import { markSandboxRuntimeReady } from './runtimeStatus';

/** The first run downloads the engine, which can take a while on a slow connection. */
export const PYTHON_WAIT_MS = 120_000;

export interface PythonRequest { id: string; html: string }

export type PythonMessage =
  | { kind: 'out'; requestId: string; text: string }
  | { kind: 'done'; requestId: string; ok: boolean; error?: string; files?: MadeFile[] };

/** A file a skill script created, returned by its page. */
export interface MadeFile { name: string; base64: string }

/** Reads one message from the page. Anything that is not from the Python page is ignored. */
export function parsePythonMessage(raw: string): PythonMessage | null {
  let data: any;
  try { data = JSON.parse(raw); } catch { return null; }
  if (!data || data.atlas !== 'python' || typeof data.requestId !== 'string') return null;
  if (data.kind === 'out' && typeof data.text === 'string') return { kind: 'out', requestId: data.requestId, text: data.text };
  if (data.kind === 'done') {
    const files = Array.isArray(data.files) ? data.files.filter((f: any) => typeof f?.name === 'string' && typeof f?.base64 === 'string') : [];
    return { kind: 'done', requestId: data.requestId, ok: data.ok === true, error: typeof data.error === 'string' ? data.error : undefined, ...(files.length ? { files } : {}) };
  }
  return null;
}

interface Waiting { output: string; resolve: (r: SandboxResult) => void; timer: ReturnType<typeof setTimeout>; python: boolean }

export interface PageEngine { python: boolean; waitMs: number }
const PYTHON_ENGINE: PageEngine = { python: true, waitMs: PYTHON_WAIT_MS };

class PythonSandbox {
  private listener: ((req: PythonRequest | null) => void) | null = null;
  private current: PythonRequest | null = null;
  private waiting = new Map<string, Waiting>();
  private seq = 0;
  private queue: Promise<unknown> = Promise.resolve();

  constructor() {
    agentActivity.onStop(() => this.stopAll());
  }

  /** The host registers here to show the current program's page. */
  subscribe(listener: (req: PythonRequest | null) => void): () => void {
    this.listener = listener;
    listener(this.current);
    return () => { if (this.listener === listener) this.listener = null; };
  }

  /** Runs one program; [input] is its standard input (what input() reads). */
  run(code: string, input = ''): Promise<SandboxResult> {
    if (code.length > SANDBOX_LIMITS.maxCodeChars) {
      return Promise.reject(new Error(`The code is too long (over ${SANDBOX_LIMITS.maxCodeChars} characters). Split it into smaller programs.`));
    }
    return this.runPage((id) => pyodidePage(id, code, input));
  }

  /**
   * Runs a prepared engine page, one at a time. Used for the playground's programs, skill scripts and the other engines.
   * [engine] says which engine a success proves: Python unless the page runs something else.
   */
  runPage(build: (id: string) => string, engine: PageEngine = PYTHON_ENGINE): Promise<SandboxResult> {
    const next = this.queue.then(() => this.runOne(build, engine));
    this.queue = next.catch(() => undefined);
    return next;
  }

  /** The host passes each message from the page here. */
  receive(raw: string): void {
    const msg = parsePythonMessage(raw);
    if (!msg) return;
    const w = this.waiting.get(msg.requestId);
    if (!w) return;
    if (msg.kind === 'out') {
      w.output = `${w.output + msg.text}\n`.slice(0, PYTHON_OUTPUT_LIMIT);
      return;
    }
    this.finish(msg.requestId, { ok: msg.ok, output: w.output.trimEnd(), error: msg.error, ...(msg.files ? { files: msg.files } : {}) });
  }

  private runOne(build: (id: string) => string, engine: PageEngine): Promise<SandboxResult> {
    if (agentActivity.isStopped()) return Promise.reject(new Error(STOPPED_MESSAGE));
    const id = `py${++this.seq}`;
    return new Promise<SandboxResult>((resolve) => {
      const timer = setTimeout(() => {
        this.finish(id, { ok: false, output: this.waiting.get(id)?.output ?? '', error: 'The run did not finish in time. A loop may never end, or the engine could not download.' });
      }, engine.waitMs);
      this.waiting.set(id, { output: '', resolve, timer, python: engine.python });
      this.current = { id, html: build(id) };
      this.listener?.(this.current);
    });
  }

  /** Stops the Python run in progress from the screen's Stop button. */
  stop(): void {
    this.stopAll();
  }

  private finish(id: string, result: SandboxResult): void {
    const w = this.waiting.get(id);
    if (!w) return;
    clearTimeout(w.timer);
    this.waiting.delete(id);
    this.current = null;
    this.listener?.(null);
    // A successful run proves the downloaded Python engine loaded on this device.
    if (result.ok && w.python) void markSandboxRuntimeReady('python');
    w.resolve(result);
  }

  private stopAll(): void {
    for (const id of [...this.waiting.keys()]) this.finish(id, { ok: false, output: '', error: STOPPED_MESSAGE });
  }
}

export const pythonSandbox = new PythonSandbox();
