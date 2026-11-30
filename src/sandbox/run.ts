/**
 * Runs model-written JavaScript safely, and returns what it produced as plain data. The code is never trusted: it is parsed and
 * interpreted (see machine.ts), it only sees the frozen globals in safety.ts plus a copy of the input it was given, and it is stopped by
 * step, time, depth, size and output limits. It cannot reach the app, the file system, the network or the real global object. A run that
 * goes wrong returns a message and a kind (syntax, runtime, limit, blocked, cancelled); it never throws.
 *
 * One honest limit: a run is one stretch of work on the phone's JavaScript thread, bounded by the time limit (two seconds unless asked
 * for more), so "Stop" can only take effect between runs, not inside one. A regular expression in the middle of matching cannot be
 * interrupted either, which is why patterns that can blow up are refused (safety.ts) and a regular expression is never run on a huge text.
 */
import { parse } from 'acorn';
import './expressions';
import './statements';
import { hoistFunctions } from './functions';
import { evaluate, Machine, type Node } from './machine';
import { DEFAULT_LIMITS, makeGlobals, type Limits } from './safety';
import { BreakSignal, ContinueSignal, ReturnSignal, SandboxError, Scope, ThrownValue, type ErrorKind } from './scope';

export interface RunOptions {
  /** Data the code reads as `input`. It is copied, so the code cannot change the caller's data. */
  input?: unknown;
  /** Text files the caller already read for the code, by name: the code reads them as `files`. */
  files?: Record<string, string>;
  limits?: Partial<Limits>;
  /** Asked now and then; when it returns true the run stops. */
  cancelled?: () => boolean;
}

export type RunResult =
  | { ok: true; value: unknown; logs: string[]; steps: number }
  | { ok: false; kind: ErrorKind; error: string; logs: string[]; steps: number };

const MAX_CODE_CHARS = 50_000;
const MAX_LOG_LINES = 200;

/** Turns a result into plain data a model or a screen can show: no functions, no cycles, dates as text, collections as lists. */
export function toPlain(value: unknown, limits: Limits = DEFAULT_LIMITS): unknown {
  const path = new Set<object>(); // the objects being walked right now, from the top down to here
  let budget = limits.maxArray;
  const walk = (v: unknown, depth: number): unknown => {
    if (--budget < 0) throw new SandboxError('limit', 'The result is too large to return.');
    if (v === null || typeof v === 'boolean' || typeof v === 'string') return v;
    if (typeof v === 'number') return Number.isFinite(v) ? v : String(v);
    if (v === undefined) return undefined;
    if (typeof v === 'function') return '[function]';
    if (typeof v !== 'object') return String(v);
    if (depth > 12) return '[too deep]';
    if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString();
    if (v instanceof Error) return { error: v.message };
    // Only an object that contains itself is circular: the same object appearing twice (the same row listed twice) is not.
    if (path.has(v)) return '[circular]';
    path.add(v);
    try {
      if (v instanceof Set) return [...v].map((x) => walk(x, depth + 1));
      if (v instanceof Map) return [...v].every(([k]) => typeof k === 'string') ? Object.fromEntries([...v].map(([k, x]) => [k, walk(x, depth + 1)])) : [...v].map(([k, x]) => [walk(k, depth + 1), walk(x, depth + 1)]);
      if (Array.isArray(v)) return v.map((x) => walk(x, depth + 1));
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, depth + 1)]));
    } finally { path.delete(v); }
  };
  return walk(value, 0);
}

const show = (v: unknown, limits: Limits): string => { if (typeof v === 'string') return v; try { return JSON.stringify(toPlain(v, limits)) ?? String(v); } catch { return String(v); } };

/** A copy of data for the code, so what it does to `input` stays inside the run. */
function copyIn(value: unknown, limits: Limits): unknown {
  const text = JSON.stringify(value ?? null);
  if (text.length > limits.maxString) throw new SandboxError('limit', 'The input is too large for the code to read.');
  return JSON.parse(text);
}

function describe(e: unknown): { kind: ErrorKind; error: string } {
  if (e instanceof SandboxError) return { kind: e.kind, error: e.message };
  if (e instanceof ThrownValue) return { kind: 'runtime', error: `Uncaught: ${e.value instanceof Error ? e.value.message : String(e.value)}` };
  if (e instanceof BreakSignal || e instanceof ContinueSignal) return { kind: 'runtime', error: 'break or continue outside a loop' };
  const message = e instanceof Error ? e.message : String(e);
  return /call stack/i.test(message) ? { kind: 'limit', error: 'The code nested too deeply.' } : { kind: 'runtime', error: message.slice(0, 200) };
}

/** Runs the statements of a program and returns the value of the last expression, or of a `return`. */
function execute(m: Machine, body: Node[], scope: Scope): unknown {
  hoistFunctions(m, body, scope);
  let last: unknown;
  try {
    for (const st of body) { const v = evaluate(m, st, scope); if (st.type === 'ExpressionStatement') last = v; }
  } catch (e) {
    if (e instanceof ReturnSignal) return e.value;
    throw e;
  }
  return last;
}

export function runCode(code: string, opts: RunOptions = {}): RunResult {
  const limits: Limits = { ...DEFAULT_LIMITS, ...opts.limits };
  const logs: string[] = [];
  let chars = 0;
  const log = (args: unknown[]) => {
    if (logs.length >= MAX_LOG_LINES || chars >= limits.maxOutput) return;
    const line = args.map((a) => show(a, limits)).join(' ').slice(0, limits.maxOutput - chars);
    chars += line.length;
    logs.push(line);
  };
  const m = new Machine(limits, Date.now, opts.cancelled);
  const fail = (e: unknown): RunResult => ({ ok: false, ...describe(e), logs, steps: m.steps });
  try {
    if (code.length > MAX_CODE_CHARS) throw new SandboxError('limit', `The code is longer than ${MAX_CODE_CHARS} characters.`);
    let program: Node;
    try { program = parse(code, { ecmaVersion: 2021, sourceType: 'script', allowReturnOutsideFunction: true }); } catch (e) { throw new SandboxError('syntax', String((e as Error).message).slice(0, 160)); }
    const globals = makeGlobals({ limits, log, input: copyIn(opts.input, limits), files: copyIn(opts.files ?? {}, limits) });
    const root = new Scope(null, true);
    for (const [name, value] of Object.entries(globals)) root.declare(name, value, 'const');
    const value = execute(m, program.body, new Scope(root, true));
    return { ok: true, value: toPlain(value, limits), logs, steps: m.steps };
  } catch (e) {
    return fail(e);
  }
}
