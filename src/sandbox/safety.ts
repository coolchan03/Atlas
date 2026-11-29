/**
 * What model-written code is and is not allowed to touch. The code gets a small, frozen set of globals (maths, JSON, text, dates,
 * collections, the input it was given and a console that only collects text); it cannot reach the real global object, the
 * prototype chain, `Function`, `eval`, the network, the file system or any of the app. Every limit that stops runaway code lives here
 * so it can be read and tested in one place.
 */
import { SandboxError } from './scope';

export interface Limits {
  /** Evaluation steps (one per piece of syntax): stops infinite loops. */
  maxSteps: number;
  /** Wall-clock time in milliseconds. */
  maxMs: number;
  /** Nested function calls: stops runaway recursion before the phone's own stack does. */
  maxDepth: number;
  /** Characters in any one string the code builds. */
  maxString: number;
  /** Items in any one array the code builds. */
  maxArray: number;
  /** Characters of console output kept. */
  maxOutput: number;
  /** A regular expression is never run on more characters than this. */
  maxRegexInput: number;
}

export const DEFAULT_LIMITS: Limits = { maxSteps: 1_000_000, maxMs: 2000, maxDepth: 120, maxString: 1_000_000, maxArray: 1_000_000, maxOutput: 20_000, maxRegexInput: 100_000 };

/** Property names that lead out of the sandbox (to `Function`, to the prototype chain, to the caller). Reading or writing them is refused. */
export const BLOCKED_KEYS: ReadonlySet<string> = new Set(['constructor', '__proto__', 'prototype', '__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__', 'caller', 'callee']);
/** `stack` is an ordinary word in data (a parser's stack), so it is only refused on a real error object, whose stack names the phone's files. */
export const hidesStack = (obj: unknown, key: unknown): boolean => key === 'stack' && obj instanceof Error;

const limit = (message: string) => new SandboxError('limit', message);

/** Throws when a string or array the code made is larger than the limits allow. Returns the value, so it can be used inline. */
export function checkSize<T>(value: T, limits: Limits): T {
  if (typeof value === 'string' && value.length > limits.maxString) throw limit(`A text grew past ${limits.maxString} characters.`);
  if (Array.isArray(value) && value.length > limits.maxArray) throw limit(`A list grew past ${limits.maxArray} items.`);
  return value;
}

const REGEX_METHODS = new Set(['match', 'matchAll', 'replace', 'replaceAll', 'search', 'split', 'test', 'exec']);
/** Methods that turn a text argument into a regular expression themselves. */
const TEXT_IS_PATTERN = new Set(['match', 'matchAll', 'search']);

/**
 * True when a pattern can take exponentially long on some input: a group that is repeated (+, *, or {n,}) and that itself contains a
 * repeat or a choice (|), at any depth. `(a+)+`, `((a+))+`, `(a|aa)+` and `(\d+\s*)*` are refused; `(abc)+`, `(\d{3})+` and `a+b*` are fine.
 * The engine cannot interrupt a regular expression that has started, so the pattern is judged before it is built. It is deliberately
 * strict: a pattern refused here is rewritten more simply.
 */
function canRunForEver(source: string): boolean {
  const open: Array<{ repeats: boolean }> = [];
  const mark = (): void => { if (open.length) open[open.length - 1].repeats = true; };
  const repeatFollows = (i: number): boolean => /^(?:[+*]|\{\d+,\d*\})/.test(source.slice(i + 1));
  let inClass = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === '\\') i++;
    else if (inClass) inClass = c !== ']';
    else if (c === '[') inClass = true;
    else if (c === '(') open.push({ repeats: false });
    else if (c === '|' || c === '+' || c === '*' || (c === '{' && /^\{\d+,\d*\}/.test(source.slice(i)))) mark(); // a choice counts like a repeat
    else if (c === ')') {
      const group = open.pop();
      if (group?.repeats && repeatFollows(i)) return true;
      if (group?.repeats || repeatFollows(i)) mark();
    }
  }
  return false;
}

export function makeRegExp(pattern: unknown, flags: unknown): RegExp {
  const source = pattern instanceof RegExp ? pattern.source : String(pattern ?? '');
  if (source.length > 300) throw limit('A regular expression longer than 300 characters is not allowed.');
  if (canRunForEver(source)) throw new SandboxError('blocked', 'This regular expression could take far too long to run (a repeated group that itself repeats or chooses). Write it more simply.');
  try { return new RegExp(source, String(flags ?? (pattern instanceof RegExp ? pattern.flags : ''))); } catch (e) { throw new SandboxError('runtime', `Invalid regular expression: ${String((e as Error).message).slice(0, 80)}`); }
}

/**
 * Checks a method call before it runs, for the calls that could allocate or loop far beyond the limits in one native step:
 * repeating or padding a string, and running a regular expression on a very long text.
 */
export function guardCall(call: { name: string; receiver: unknown; args: unknown[] }, limits: Limits): void {
  const { name, receiver, args } = call;
  if (name === 'repeat' && typeof receiver === 'string') {
    const n = Number(args[0]);
    if (Number.isNaN(n) || n < 0 || n * receiver.length > limits.maxString) throw limit(`Repeating a text that many times would pass ${limits.maxString} characters.`);
  }
  if ((name === 'padStart' || name === 'padEnd') && Number(args[0]) > limits.maxString) throw limit('Padding a text that far would pass the size limit.');
  guardGrowth({ name, receiver, args }, limits);
  if (TEXT_IS_PATTERN.has(name) && typeof args[0] === 'string') makeRegExp(args[0], undefined); // `text.match("(a+)+$")` builds a regular expression too: it gets the same check
  if (REGEX_METHODS.has(name)) {
    const text = typeof receiver === 'string' ? receiver : typeof args[0] === 'string' ? args[0] : '';
    const regex = args.some((a) => a instanceof RegExp) || receiver instanceof RegExp || (TEXT_IS_PATTERN.has(name) && typeof args[0] === 'string');
    if (text.length > limits.maxRegexInput && regex) throw limit(`A regular expression is not run on more than ${limits.maxRegexInput} characters.`);
  }
}

/** A replace that could build a text far beyond the limit. */
function guardReplace(call: { name: string; receiver: unknown; args: unknown[] }, limits: Limits): void {
  const { name, receiver, args } = call;
  if (!(name === 'replace' || name === 'replaceAll') || typeof receiver !== 'string' || typeof args[1] !== 'string') return;
  // One replacement adds the replacement text once; every occurrence of a global replace adds it once each (never more than one per character).
  const many = name === 'replaceAll' || (args[0] instanceof RegExp && args[0].global);
  const matches = typeof args[0] === 'string' ? Math.max(0, receiver.split(args[0]).length - 1) : (receiver.match(args[0] as RegExp)?.length ?? 0);
  const copies = !many ? 1 : matches;
  // $&, $` and $' paste the match, the text before it or the text after it: one replacement can then add a whole text's length.
  const each = args[1].includes('$') ? args[1].length + receiver.length : args[1].length;
  if (receiver.length + copies * each > limits.maxString * 4) throw limit('That replacement could make the text pass the size limit.');
}

/** Refuses a call whose RESULT would be far beyond the size limits, before it is built: growing a list, joining with a long separator, replacing with a long text. */
function guardGrowth(call: { name: string; receiver: unknown; args: unknown[] }, limits: Limits): void {
  const { name, receiver, args } = call;
  const tooLong = (): never => { throw limit(`A list longer than ${limits.maxArray} items is not allowed.`); };
  if (Array.isArray(receiver)) {
    if ((name === 'push' || name === 'unshift') && receiver.length + args.length > limits.maxArray) tooLong();
    if (name === 'splice' && receiver.length + Math.max(0, args.length - 2) > limits.maxArray) tooLong();
    if (name === 'concat' && receiver.length + args.reduce<number>((n, a) => n + (Array.isArray(a) ? a.length : 1), 0) > limits.maxArray) tooLong();
    if (name === 'join' && receiver.length * (typeof args[0] === 'string' ? args[0].length : 1) + receiver.reduce<number>((n, x) => n + (typeof x === 'object' && x !== null ? 16 : String(x).length), 0) > limits.maxString) throw limit(`Joining that would pass ${limits.maxString} characters.`);
  }
  guardReplace(call, limits);
}

/** Builds a list of the given length, refusing sizes beyond the limit. */
function sizedArray(n: unknown, limits: Limits): unknown[] {
  const length = Number(n);
  if (!Number.isInteger(length) || length < 0 || length > limits.maxArray) throw limit(`A list longer than ${limits.maxArray} items is not allowed.`);
  return new Array(length);
}

/** Wraps a function so it can be given to the code but not changed by it: frozen, with its fixed properties copied on. */
const frozenFn = <F extends (...a: any[]) => unknown>(fn: F, statics: Record<string, unknown> = {}): F => Object.freeze(Object.assign(fn, statics));

export interface Env { limits: Limits; log: (args: unknown[]) => void; input: unknown; files: unknown }

/** The globals the code can see. All frozen: nothing the code does can change what a later run sees. */
export function makeGlobals(env: Env): Record<string, unknown> {
  const { limits } = env;
  const pick = (source: object, keys: string[]) => Object.fromEntries(keys.map((k) => [k, (source as Record<string, unknown>)[k]]));
  const Mathx = Object.freeze(pick(Math, Object.getOwnPropertyNames(Math)));
  const jsonSafe = Object.freeze({
    parse: (s: unknown) => { const t = String(s); if (t.length > limits.maxString) throw limit('That JSON text is too long.'); return JSON.parse(t); },
    stringify: (v: unknown, _replacer?: unknown, space?: unknown) => checkSize(JSON.stringify(v, undefined, typeof space === 'number' || typeof space === 'string' ? space : undefined), limits),
  });
  const ObjectX = Object.freeze({
    keys: Object.keys, values: Object.values, entries: Object.entries, fromEntries: Object.fromEntries, freeze: Object.freeze, isFrozen: Object.isFrozen,
    assign: (target: object, ...sources: object[]) => { if (Object.isFrozen(target)) throw new SandboxError('blocked', 'That object cannot be changed.'); return Object.assign(target, ...sources); },
  });
  const ArrayX = frozenFn(function SandboxArray(...a: unknown[]) { return a.length === 1 && typeof a[0] === 'number' ? sizedArray(a[0], limits) : a; }, {
    isArray: Array.isArray, of: (...a: unknown[]) => a,
    from: (src: unknown, fn?: (v: unknown, i: number) => unknown) => {
      const length = (src as { length?: unknown } | null)?.length;
      if (typeof length === 'number' && length > limits.maxArray) throw limit('A list that long is not allowed.');
      return checkSize(fn ? Array.from(src as ArrayLike<unknown>, fn) : Array.from(src as ArrayLike<unknown>), limits);
    },
  });
  const error = (name: string) => frozenFn(function ErrorLike(m?: unknown) { const e = new Error(m === undefined ? '' : String(m)); e.name = name; return e; });
  return Object.freeze({
    Math: Mathx, JSON: jsonSafe, Object: ObjectX, Array: ArrayX,
    Number: frozenFn((v?: unknown) => Number(v), { isFinite: Number.isFinite, isInteger: Number.isInteger, isNaN: Number.isNaN, isSafeInteger: Number.isSafeInteger, parseFloat, parseInt, MAX_SAFE_INTEGER: Number.MAX_SAFE_INTEGER, MIN_SAFE_INTEGER: Number.MIN_SAFE_INTEGER, EPSILON: Number.EPSILON, MAX_VALUE: Number.MAX_VALUE, MIN_VALUE: Number.MIN_VALUE, POSITIVE_INFINITY: Infinity, NEGATIVE_INFINITY: -Infinity }),
    String: frozenFn((v?: unknown) => (v === undefined ? '' : String(v)), { fromCharCode: String.fromCharCode }),
    Boolean: frozenFn((v?: unknown) => Boolean(v)),
    // These are `function`s, not arrows, because the code calls them with `new` and an arrow is not a constructor (Hermes keeps arrows as they are).
    Date: frozenFn(function SandboxDate(...a: unknown[]) { return a.length ? new (Date as any)(...a) : new Date(); }, { now: Date.now, parse: Date.parse, UTC: Date.UTC }),
    Map: frozenFn(function SandboxMap(init?: Iterable<readonly [unknown, unknown]>) { return new Map(init); }),
    Set: frozenFn(function SandboxSet(init?: Iterable<unknown>) { return new Set(init); }),
    RegExp: frozenFn(function SandboxRegExp(p: unknown, f?: unknown) { return makeRegExp(p, f); }),
    Error: error('Error'), TypeError: error('TypeError'), RangeError: error('RangeError'),
    parseInt: Number.parseInt, parseFloat: Number.parseFloat, isNaN: (v: unknown) => Number.isNaN(Number(v)), isFinite: (v: unknown) => Number.isFinite(Number(v)),
    NaN, Infinity,
    console: Object.freeze({ log: (...a: unknown[]) => env.log(a), info: (...a: unknown[]) => env.log(a), warn: (...a: unknown[]) => env.log(a), error: (...a: unknown[]) => env.log(a) }),
    input: env.input, files: env.files,
  });
}
