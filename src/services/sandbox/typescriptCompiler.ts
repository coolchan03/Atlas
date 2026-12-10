/**
 * Compiles TypeScript to JavaScript on the phone. The TypeScript compiler (from its official CDN) runs inside a hidden web view,
 * the same way Python runs in Pyodide. The compiled JavaScript then runs in the JavaScript playground (codeSandbox).
 * This checks syntax and produces the JavaScript. Type errors need a full program check, which this does not do yet.
 * Pure parts (the page builder and message reader) are separate from the single running compile, which is owned here.
 */
import { agentActivity, STOPPED_MESSAGE } from '../agentActivity';

export const TYPESCRIPT_VERSION = '5.4.5';
export const TYPESCRIPT_URL = `https://cdn.jsdelivr.net/npm/typescript@${TYPESCRIPT_VERSION}/lib/typescript.js`;
/** The first compile downloads the compiler, so it gets a longer wait. */
export const TYPESCRIPT_WAIT_MS = 120_000;

/** JSON for a script block: "<" is escaped so program text cannot close the script tag. */
const scriptJson = (v: string): string => JSON.stringify(v).replace(/</g, '\\u003c');

/** The page that compiles one program. It posts back the JavaScript, or the syntax errors with their line numbers. */
export function tsCompilerPage(requestId: string, code: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"></head><body>
<script src="${TYPESCRIPT_URL}"></script>
<script>
(function () {
  var REQ = ${scriptJson(requestId)};
  var CODE = ${scriptJson(code)};
  function post(o) { o.atlas = 'typescript'; o.requestId = REQ; window.ReactNativeWebView.postMessage(JSON.stringify(o)); }
  try {
    if (typeof ts === 'undefined') throw new Error('The TypeScript compiler did not download. Check the internet connection, then run it again.');
    var result = ts.transpileModule(CODE, { reportDiagnostics: true, fileName: 'program.ts',
      compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None } });
    var problems = (result.diagnostics || []).map(function (d) {
      var line = d.start === undefined ? 0 : CODE.slice(0, d.start).split('\\n').length;
      return { line: line, message: ts.flattenDiagnosticMessageText(d.messageText, '\\n') };
    });
    if (problems.length) post({ kind: 'done', ok: false, problems: problems });
    else post({ kind: 'done', ok: true, js: result.outputText });
  } catch (e) {
    post({ kind: 'done', ok: false, error: String(e && e.message ? e.message : e) });
  }
})();
</script></body></html>`;
}

export interface TsRequest { id: string; html: string }

export interface TsProblem { line: number; message: string }

export type TsCompileResult =
  | { ok: true; js: string }
  | { ok: false; problems: TsProblem[]; error?: string };

/** Reads one message from the compiler page. Anything that is not from it is ignored. */
export function parseTsMessage(raw: string): { requestId: string; result: TsCompileResult } | null {
  let data: any;
  try { data = JSON.parse(raw); } catch { return null; }
  if (!data || data.atlas !== 'typescript' || typeof data.requestId !== 'string' || data.kind !== 'done') return null;
  if (data.ok === true && typeof data.js === 'string') return { requestId: data.requestId, result: { ok: true, js: data.js } };
  const problems: TsProblem[] = Array.isArray(data.problems)
    ? data.problems.filter((p: any) => typeof p?.line === 'number' && typeof p?.message === 'string')
    : [];
  return { requestId: data.requestId, result: { ok: false, problems, error: typeof data.error === 'string' ? data.error : undefined } };
}

/** The plain-words report for syntax errors: each one by line. */
export function typescriptReport(problems: TsProblem[]): string {
  const word = problems.length === 1 ? 'problem' : 'problems';
  return [`TypeScript check: ${problems.length} ${word}. The code was not run.`, ...problems.map((p) => `line ${p.line}: ${p.message}`)].join('\n');
}

interface Waiting { resolve: (r: TsCompileResult) => void; timer: ReturnType<typeof setTimeout> }

class TypeScriptCompiler {
  private listener: ((req: TsRequest | null) => void) | null = null;
  private current: TsRequest | null = null;
  private waiting = new Map<string, Waiting>();
  private seq = 0;
  private queue: Promise<unknown> = Promise.resolve();

  constructor() {
    agentActivity.onStop(() => this.stopAll());
  }

  subscribe(listener: (req: TsRequest | null) => void): () => void {
    this.listener = listener;
    listener(this.current);
    return () => { if (this.listener === listener) this.listener = null; };
  }

  /** Compiles one program. Calls queue, so one compile runs at a time. */
  compile(code: string): Promise<TsCompileResult> {
    const next = this.queue.then(() => this.compileOne(code));
    this.queue = next.catch(() => undefined);
    return next;
  }

  /** The host passes each message from the compiler page here. */
  receive(raw: string): void {
    const msg = parseTsMessage(raw);
    if (!msg) return;
    this.finish(msg.requestId, msg.result);
  }

  private compileOne(code: string): Promise<TsCompileResult> {
    if (agentActivity.isStopped()) return Promise.reject(new Error(STOPPED_MESSAGE));
    const id = `ts${++this.seq}`;
    return new Promise<TsCompileResult>((resolve) => {
      const timer = setTimeout(() => {
        this.finish(id, { ok: false, problems: [], error: 'The TypeScript compile did not finish in time. The compiler may not have downloaded.' });
      }, TYPESCRIPT_WAIT_MS);
      this.waiting.set(id, { resolve, timer });
      this.current = { id, html: tsCompilerPage(id, code) };
      this.listener?.(this.current);
    });
  }

  private finish(id: string, result: TsCompileResult): void {
    const w = this.waiting.get(id);
    if (!w) return;
    clearTimeout(w.timer);
    this.waiting.delete(id);
    this.current = null;
    this.listener?.(null);
    w.resolve(result);
  }

  private stopAll(): void {
    for (const id of [...this.waiting.keys()]) this.finish(id, { ok: false, problems: [], error: STOPPED_MESSAGE });
  }
}

export const typescriptCompiler = new TypeScriptCompiler();
