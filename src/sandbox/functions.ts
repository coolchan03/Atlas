/**
 * Destructuring and functions for the sandbox interpreter. A function the code defines becomes an ordinary JavaScript function that, when
 * called (by the code, or by a built-in such as `array.map`), runs the interpreter again on its body, so every call counts steps and depth.
 */
import { evaluate, getMember, setMember, type Machine, type Node } from './machine';
import { ReturnSignal, SandboxError, Scope } from './scope';

type Mode = 'var' | 'let' | 'const' | 'assign';
/** Where a value is being put: the machine, the scope, and whether this declares (var, let, const) or assigns. */
export interface Bind { m: Machine; scope: Scope; mode: Mode }

function bindName(b: Bind, name: string, value: unknown): void {
  if (b.mode === 'assign') b.scope.set(name, value); else b.scope.declare(name, value, b.mode);
}

const objectKey = (m: Machine, p: Node, s: Scope): unknown => (p.computed ? evaluate(m, p.key, s) : p.key.type === 'Identifier' ? p.key.name : p.key.value);

function bindObject(b: Bind, pattern: Node, value: unknown): void {
  const { m, scope } = b;
  if (value === null || value === undefined) throw new SandboxError('runtime', `Cannot destructure ${value}`);
  const used: unknown[] = [];
  for (const p of pattern.properties) {
    if (p.type === 'RestElement') {
      const rest: Record<string, unknown> = {};
      for (const k of Object.keys(value as object)) if (!used.includes(k)) rest[k] = getMember(value, k);
      bindPattern(b, p.argument, rest);
    } else {
      const key = objectKey(m, p, scope);
      used.push(String(key));
      bindPattern(b, p.value, getMember(value, key));
    }
  }
}

function bindArray(b: Bind, pattern: Node, value: unknown): void {
  if (value === null || value === undefined) throw new SandboxError('runtime', `Cannot destructure ${value}`);
  const items = Array.from(value as Iterable<unknown>);
  pattern.elements.forEach((el: Node | null, i: number) => {
    if (!el) return;
    if (el.type === 'RestElement') bindPattern(b, el.argument, items.slice(i));
    else bindPattern(b, el, items[i]);
  });
}

/** Puts a value into a name, a property, or a destructuring pattern (for declarations, `mode` is the keyword; for plain assignment it is 'assign'). */
export function bindPattern(b: Bind, pattern: Node, value: unknown): void {
  const { m, scope } = b;
  switch (pattern.type) {
    case 'Identifier': return bindName(b, pattern.name, value);
    case 'MemberExpression': return setMember(m, { obj: evaluate(m, pattern.object, scope), key: pattern.computed ? evaluate(m, pattern.property, scope) : pattern.property.name }, value);
    case 'ObjectPattern': return bindObject(b, pattern, value);
    case 'ArrayPattern': return bindArray(b, pattern, value);
    case 'AssignmentPattern': return bindPattern(b, pattern.left, value === undefined ? evaluate(m, pattern.right, scope) : value);
    default: throw new SandboxError('blocked', `${pattern.type} cannot be assigned to.`);
  }
}

/** Declares the functions written in a list of statements before any of them runs, so a function can be called above where it is written. */
export function hoistFunctions(m: Machine, body: Node[], scope: Scope): void {
  for (const st of body) if (st.type === 'FunctionDeclaration') scope.declare(st.id.name, makeFunction(m, st, scope), 'var');
}

function invoke(m: Machine, n: Node, call: { scope: Scope; self: unknown; args: unknown[] }): unknown {
  const { scope, self, args } = call;
  if (++m.depth > m.limits.maxDepth) { m.depth--; throw new SandboxError('limit', `Functions called each other more than ${m.limits.maxDepth} levels deep (a function that calls itself without stopping?).`); }
  try {
    const local = new Scope(scope, true);
    if (n.type !== 'ArrowFunctionExpression') local.declare('%this', self, 'let');
    n.params.forEach((p: Node, i: number) => bindPattern({ m, scope: local, mode: 'let' }, p.type === 'RestElement' ? p.argument : p, p.type === 'RestElement' ? args.slice(i) : args[i]));
    if (n.expression) return evaluate(m, n.body, local);
    hoistFunctions(m, n.body.body, local);
    for (const st of n.body.body) evaluate(m, st, local);
    return undefined;
  } catch (e) {
    if (e instanceof ReturnSignal) return e.value;
    throw e;
  } finally {
    m.depth--;
  }
}

/** The function a `function` or arrow expression or declaration stands for. */
export function makeFunction(m: Machine, n: Node, scope: Scope): (...args: unknown[]) => unknown {
  if (n.async) throw new SandboxError('blocked', 'async functions are not supported: the code runs all at once.');
  if (n.generator) throw new SandboxError('blocked', 'Generators are not supported.');
  const named = n.type === 'FunctionExpression' && n.id;
  // A named function expression can call itself by name, from inside only.
  const home = named ? new Scope(scope) : scope;
  // A function called with no owner is handed the real global object by some engines: the code must never see it.
  const fn = function (this: unknown, ...args: unknown[]): unknown { return invoke(m, n, { scope: home, self: this === globalThis ? undefined : this, args }); };
  if (named) home.declare(n.id.name, fn, 'const');
  return fn;
}
