/**
 * The core of the sandbox interpreter: the counter that stops runaway code, the table of handlers (one small function per kind of
 * syntax, added by statements.ts and expressions.ts), and the only two ways code can read or write a property. Everything the
 * code does passes through `evaluate`, which counts a step each time, so no loop can run unnoticed.
 */
import { BLOCKED_KEYS, checkSize, guardCall, hidesStack, type Limits } from './safety';
import { SandboxError, type Scope } from './scope';

export type Node = any; // acorn's tree: nodes are plain objects with a `type`

export class Machine {
  steps = 0;
  depth = 0;
  readonly deadline: number;
  constructor(readonly limits: Limits, readonly now: () => number = Date.now, readonly cancelled: () => boolean = () => false) { this.deadline = now() + limits.maxMs; }

  /** One step. Checks the step limit every time, and the clock and the cancel flag every 1,024 steps. */
  tick(): void {
    if (++this.steps > this.limits.maxSteps) throw new SandboxError('limit', `The code ran for more than ${this.limits.maxSteps} steps. Is there a loop that never ends?`);
    if (this.steps % 1024 === 0) {
      if (this.now() > this.deadline) throw new SandboxError('limit', `The code ran for more than ${this.limits.maxMs / 1000} seconds.`);
      if (this.cancelled()) throw new SandboxError('cancelled', 'Stopped.');
    }
  }
}

type Handler = (m: Machine, n: Node, s: Scope) => unknown;
const HANDLERS: Record<string, Handler> = {};
/** Adds the handler for one kind of syntax. */
export const register = (type: string, handler: Handler): void => { HANDLERS[type] = handler; };

const UNSUPPORTED: Record<string, string> = {
  ClassDeclaration: 'Classes are not supported: use functions and plain objects.', ClassExpression: 'Classes are not supported: use functions and plain objects.',
  AwaitExpression: 'async and await are not supported: the code runs all at once.', YieldExpression: 'Generators are not supported.',
  TaggedTemplateExpression: 'Tagged templates are not supported.', ImportDeclaration: 'import is not supported: the code cannot load other code.',
  WithStatement: 'with is not supported.', LabeledStatement: 'Labels are not supported.', MetaProperty: 'That is not supported.',
};

/** Runs one piece of syntax. */
export function evaluate(m: Machine, n: Node, s: Scope): unknown {
  m.tick();
  const handler = HANDLERS[n.type];
  if (!handler) throw new SandboxError('blocked', UNSUPPORTED[n.type] ?? `${n.type} is not supported.`);
  return handler(m, n, s);
}

const blocked = (key: string) => new SandboxError('blocked', `Access to "${key}" is not allowed.`);

/** The key as the engine will see it, after refusing the ones that lead out of the sandbox. */
function safeKey(key: unknown): string | number {
  if (typeof key === 'symbol') throw new SandboxError('blocked', 'Symbols are not supported.');
  const k = typeof key === 'number' ? key : String(key);
  if (typeof k === 'string' && BLOCKED_KEYS.has(k)) throw blocked(k);
  return k;
}

export function getMember(obj: unknown, key: unknown): unknown {
  if (obj === null || obj === undefined) throw new SandboxError('runtime', `Cannot read properties of ${obj} (reading '${String(key)}')`);
  const k = safeKey(key);
  if (hidesStack(obj, k)) throw blocked('stack');
  return (obj as Record<string | number, unknown>)[k];
}

/** A property of a value: where code reads, writes or calls something. */
export interface Ref { obj: unknown; key: unknown }

export function setMember(m: Machine, ref: Ref, value: unknown): void {
  const { obj, key } = ref;
  if (obj === null || obj === undefined) throw new SandboxError('runtime', `Cannot set properties of ${obj} (setting '${String(key)}')`);
  const k = safeKey(key);
  if (typeof obj !== 'object' && typeof obj !== 'function') return; // assigning to a text or number does nothing, as in JavaScript
  if (Object.isFrozen(obj)) throw new SandboxError('runtime', 'That value is read-only and cannot be changed.');
  if (Array.isArray(obj)) {
    const index = Number(k);
    if (k === 'length' ? Number(value) > m.limits.maxArray : Number.isInteger(index) && index >= m.limits.maxArray) throw new SandboxError('limit', `A list longer than ${m.limits.maxArray} items is not allowed.`);
  }
  (obj as Record<string | number, unknown>)[k] = checkSize(value, m.limits);
}

export function deleteMember(obj: unknown, key: unknown): boolean {
  const k = safeKey(key);
  if (obj === null || obj === undefined || typeof obj !== 'object' || Object.isFrozen(obj)) return false;
  return delete (obj as Record<string | number, unknown>)[k];
}

/** Calls `obj[key](...args)` with the checks for calls that could allocate or run far too long in one native step. */
export function callMethod(m: Machine, ref: Ref, args: unknown[]): unknown {
  const { obj, key } = ref;
  const fn = getMember(obj, key);
  if (typeof fn !== 'function') throw new SandboxError('runtime', `${String(key)} is not a function`);
  guardCall({ name: String(key), receiver: obj, args }, m.limits);
  return checkSize(fn.apply(obj, args), m.limits);
}

/** Calls a value that is not a property (a name, or the result of another call). The caller has already checked it is a function. */
export function callValue(m: Machine, fn: (...a: unknown[]) => unknown, args: unknown[]): unknown {
  return checkSize(fn(...args), m.limits);
}
