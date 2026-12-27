/**
 * Compiles TypeScript to JavaScript on the phone. The TypeScript compiler (from its official CDN) runs inside a hidden web view,
 * the same way Python runs in Pyodide. The compiled JavaScript then runs in the JavaScript playground (codeSandbox).
 * It runs the full program check (syntax, types and names) and produces the JavaScript when the program is clean.
 * Pure parts (the page builder and message reader) are separate from the single running compile, which is owned here.
 */
import { agentActivity, STOPPED_MESSAGE } from '../agentActivity';
import { ENGINE_PAGE_POLICY_TAG } from './isolation';
import { markSandboxRuntimeReady } from './runtimeStatus';

export const TYPESCRIPT_VERSION = '5.9.3';
/** The compiler's library files (lib.es2020.d.ts and the ones it pulls in) come from the same package. */
export const TYPESCRIPT_LIB_BASE = `https://cdn.jsdelivr.net/npm/typescript@${TYPESCRIPT_VERSION}/lib/`;
export const TYPESCRIPT_URL = `https://cdn.jsdelivr.net/npm/typescript@${TYPESCRIPT_VERSION}/lib/typescript.js`;
/** The first compile downloads the compiler, so it gets a longer wait. */
export const TYPESCRIPT_WAIT_MS = 120_000;

/** JSON for a script block: "<" is escaped so program text cannot close the script tag. */
const scriptJson = (v: string): string => JSON.stringify(v).replace(/</g, '\\u003c');

/**
 * The page that checks and compiles one program. It runs the compiler's full program check (types, names, and the standard
 * library), then emits the JavaScript. Library files load on demand from the same package. It posts back the JavaScript, or
 * every error in the program with its line number.
 */
export function tsCompilerPage(requestId: string, code: string): string {
  return `<!doctype html><html><head><meta charset="utf-8">${ENGINE_PAGE_POLICY_TAG}</head><body>
<script src="${TYPESCRIPT_URL}"></script>
<script>
(function () {
  var REQ = ${scriptJson(requestId)};
  var CODE = ${scriptJson(code)};
  var LIB_BASE = ${scriptJson(TYPESCRIPT_LIB_BASE)};
  var PROGRAM = 'program.ts';
  var GLOBALS = 'globals.d.ts';
  // The playground's console has log, info, warn and error, so the program may use them.
  var GLOBAL_DECLARATIONS = 'declare var console: { log(...a: any[]): void; info(...a: any[]): void; warn(...a: any[]): void; error(...a: any[]): void; };';
  function post(o) { o.atlas = 'typescript'; o.requestId = REQ; window.ReactNativeWebView.postMessage(JSON.stringify(o)); }
  function loadLib(name) {
    var xhr = new XMLHttpRequest();
    xhr.open('GET', LIB_BASE + name, false);
    xhr.send();
    if (xhr.status !== 200) throw new Error('The TypeScript library ' + name + ' did not download. Check the internet connection, then run it again.');
    return xhr.responseText;
  }
  try {
    if (typeof ts === 'undefined') throw new Error('The TypeScript compiler did not download. Check the internet connection, then run it again.');
    var options = { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None, noLib: false, strict: true, lib: [], types: [], noEmitOnError: false };
    var files = {};
    files[PROGRAM] = CODE;
    files[GLOBALS] = GLOBAL_DECLARATIONS;
    var emitted = '';
    var libCache = {};
    var host = {
      getSourceFile: function (name, languageVersion) {
        if (files[name] !== undefined) return ts.createSourceFile(name, files[name], languageVersion, true);
        var base = name.split('/').pop();
        if (libCache[base] === undefined) libCache[base] = loadLib(base);
        return ts.createSourceFile(base, libCache[base], languageVersion, true);
      },
      getDefaultLibFileName: function () { return 'lib.es2020.d.ts'; },
      writeFile: function (name, text) { if (/\\.js$/.test(name)) emitted = text; },
      getCurrentDirectory: function () { return '/'; },
      getDirectories: function () { return []; },
      fileExists: function (name) { return files[name] !== undefined || /\\.d\\.ts$/.test(name); },
      readFile: function (name) { return files[name]; },
      getCanonicalFileName: function (name) { return name; },
      useCaseSensitiveFileNames: function () { return true; },
      getNewLine: function () { return '\\n'; }
    };
    var program = ts.createProgram([PROGRAM, GLOBALS], options, host);
    var diagnostics = ts.getPreEmitDiagnostics(program).filter(function (d) { return d.file && d.file.fileName === PROGRAM; });
    if (diagnostics.length) {
      var problems = diagnostics.map(function (d) {
        var at = d.start === undefined ? { line: 0 } : d.file.getLineAndCharacterOfPosition(d.start);
        return { line: at.line + 1, message: ts.flattenDiagnosticMessageText(d.messageText, '\\n') };
      });
      post({ kind: 'done', ok: false, problems: problems });
    } else {
      program.emit(undefined, host.writeFile);
      post({ kind: 'done', ok: true, js: emitted });
    }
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

  /** Stops the compile in progress from the screen's Stop button. */
  stop(): void {
    this.stopAll();
  }

  private finish(id: string, result: TsCompileResult): void {
    const w = this.waiting.get(id);
    if (!w) return;
    clearTimeout(w.timer);
    this.waiting.delete(id);
    this.current = null;
    this.listener?.(null);
    // A successful compile proves the downloaded TypeScript compiler loaded on this device.
    if (result.ok) void markSandboxRuntimeReady('typescript');
    w.resolve(result);
  }

  private stopAll(): void {
    for (const id of [...this.waiting.keys()]) this.finish(id, { ok: false, problems: [], error: STOPPED_MESSAGE });
  }
}

export const typescriptCompiler = new TypeScriptCompiler();
