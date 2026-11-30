/**
 * Handlers for the expressions the sandbox understands: values, names, operators, calls, objects, arrays, text templates and functions.
 * Each is small and added to the table in machine.ts. Anything not listed here is refused with a message that says what to use instead.
 */
import { bindPattern, makeFunction } from './functions';
import { callMethod, callValue, deleteMember, evaluate, getMember, register, setMember, type Machine, type Node } from './machine';
import { BLOCKED_KEYS, checkSize, makeRegExp } from './safety';
import { SandboxError, type Scope } from './scope';

/** Thrown inside `a?.b` when `a` is missing, and caught by the ChainExpression around it. */
class ShortCircuit {}

const BINARY: Record<string, (a: any, b: any) => unknown> = {
  '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b, '%': (a, b) => a % b, '**': (a, b) => a ** b,
  '==': (a, b) => a == b, '!=': (a, b) => a != b, '===': (a, b) => a === b, '!==': (a, b) => a !== b, // eslint-disable-line eqeqeq
  '<': (a, b) => a < b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '>=': (a, b) => a >= b,
  '&': (a, b) => a & b, '|': (a, b) => a | b, '^': (a, b) => a ^ b, '<<': (a, b) => a << b, '>>': (a, b) => a >> b, '>>>': (a, b) => a >>> b, // eslint-disable-line no-bitwise
  in: (a, b) => { if (b === null || typeof b !== 'object') throw new SandboxError('runtime', "Cannot use 'in' on a value that is not an object"); if (typeof a === 'string' && BLOCKED_KEYS.has(a)) return false; return a in b; },
  instanceof: () => { throw new SandboxError('blocked', 'instanceof is not supported: use typeof or Array.isArray.'); },
};
const UNARY: Record<string, (v: any) => unknown> = { '-': (v) => -v, '+': (v) => +v, '!': (v) => !v, '~': (v) => ~v, void: () => undefined }; // eslint-disable-line no-bitwise

const arithmetic = (m: Machine, op: string, [a, b]: [unknown, unknown]): unknown => checkSize(BINARY[op](a, b), m.limits);
const key = (m: Machine, n: Node, s: Scope): unknown => (n.computed ? evaluate(m, n.property, s) : n.property.name);

/** The values of a call's arguments or an array's items, where `...x` spreads a list, a text or a collection into several. */
function listOf(m: Machine, items: Node[], s: Scope): unknown[] {
  const out: unknown[] = [];
  for (const it of items) {
    if (!it) out.push(undefined);
    else if (it.type === 'SpreadElement') out.push(...(evaluate(m, it.argument, s) as Iterable<unknown>));
    else out.push(evaluate(m, it, s));
    checkSize(out, m.limits);
  }
  return out;
}

/** Reads a variable, or a property when the target is `a.b` or `a[b]`. */
function readTarget(m: Machine, t: Node, s: Scope): { get: () => unknown; set: (v: unknown) => void } {
  if (t.type === 'Identifier') return { get: () => s.get(t.name), set: (v) => s.set(t.name, v) };
  if (t.type !== 'MemberExpression') throw new SandboxError('blocked', 'That cannot be assigned to.');
  const obj = evaluate(m, t.object, s);
  const k = key(m, t, s);
  return { get: () => getMember(obj, k), set: (v) => setMember(m, { obj, key: k }, v) };
}

register('Literal', (m, n) => {
  if (n.regex) return makeRegExp(n.regex.pattern, n.regex.flags);
  if (n.bigint !== undefined) throw new SandboxError('blocked', 'BigInt is not supported.');
  return n.value;
});
register('Identifier', (_m, n, s) => (n.name === 'undefined' ? undefined : s.get(n.name)));
register('ThisExpression', (_m, _n, s) => (s.has('%this') ? s.get('%this') : undefined));
register('TemplateLiteral', (m, n, s) => checkSize(n.quasis.map((q: Node, i: number) => q.value.cooked + (i < n.expressions.length ? String(evaluate(m, n.expressions[i], s)) : '')).join(''), m.limits));
register('ArrayExpression', (m, n, s) => listOf(m, n.elements, s));
register('SequenceExpression', (m, n, s) => n.expressions.reduce((_: unknown, e: Node) => evaluate(m, e, s), undefined));
register('ConditionalExpression', (m, n, s) => (evaluate(m, n.test, s) ? evaluate(m, n.consequent, s) : evaluate(m, n.alternate, s)));
register('FunctionExpression', (m, n, s) => makeFunction(m, n, s));
register('ArrowFunctionExpression', (m, n, s) => makeFunction(m, n, s));

register('ObjectExpression', (m, n, s) => {
  const out: Record<string, unknown> = {};
  for (const p of n.properties) {
    if (p.type === 'SpreadElement') { Object.assign(out, evaluate(m, p.argument, s) as object); continue; }
    if (p.kind !== 'init') throw new SandboxError('blocked', 'Getters and setters are not supported.');
    const k = String(p.computed ? evaluate(m, p.key, s) : p.key.type === 'Identifier' ? p.key.name : p.key.value);
    if (BLOCKED_KEYS.has(k)) throw new SandboxError('blocked', `Access to "${k}" is not allowed.`);
    out[k] = evaluate(m, p.value, s);
  }
  return out;
});

register('MemberExpression', (m, n, s) => {
  const obj = evaluate(m, n.object, s);
  if (n.optional && (obj === null || obj === undefined)) throw new ShortCircuit();
  return getMember(obj, key(m, n, s));
});
register('ChainExpression', (m, n, s) => { try { return evaluate(m, n.expression, s); } catch (e) { if (e instanceof ShortCircuit) return undefined; throw e; } });

register('CallExpression', (m, n, s) => {
  const c = n.callee;
  if (c.type === 'MemberExpression') {
    const obj = evaluate(m, c.object, s);
    if (c.optional && (obj === null || obj === undefined)) throw new ShortCircuit();
    const k = key(m, c, s);
    if (n.optional && typeof getMember(obj, k) !== 'function') throw new ShortCircuit();
    return callMethod(m, { obj, key: k }, listOf(m, n.arguments, s));
  }
  const fn = evaluate(m, c, s);
  if (n.optional && (fn === null || fn === undefined)) throw new ShortCircuit();
  if (typeof fn !== 'function') throw new SandboxError('runtime', `${c.type === 'Identifier' ? c.name : 'That value'} is not a function`);
  return callValue(m, fn as (...a: unknown[]) => unknown, listOf(m, n.arguments, s));
});
register('NewExpression', (m, n, s) => {
  const fn = evaluate(m, n.callee, s);
  if (typeof fn !== 'function') throw new SandboxError('runtime', 'That is not a constructor');
  return checkSize(new (fn as new (...a: unknown[]) => unknown)(...listOf(m, n.arguments, s)), m.limits);
});

register('BinaryExpression', (m, n, s) => arithmetic(m, n.operator, [evaluate(m, n.left, s), evaluate(m, n.right, s)]));
register('LogicalExpression', (m, n, s) => {
  const left = evaluate(m, n.left, s);
  if (n.operator === '&&') return left ? evaluate(m, n.right, s) : left;
  if (n.operator === '||') return left ? left : evaluate(m, n.right, s);
  return left ?? evaluate(m, n.right, s);
});

register('UnaryExpression', (m, n, s) => {
  if (n.operator === 'typeof') return n.argument.type === 'Identifier' && !s.has(n.argument.name) && n.argument.name !== 'undefined' ? 'undefined' : typeof evaluate(m, n.argument, s);
  if (n.operator === 'delete') return n.argument.type === 'MemberExpression' ? deleteMember(evaluate(m, n.argument.object, s), key(m, n.argument, s)) : false;
  return UNARY[n.operator](evaluate(m, n.argument, s));
});
register('UpdateExpression', (m, n, s) => {
  const target = readTarget(m, n.argument, s);
  const before = Number(target.get());
  target.set(n.operator === '++' ? before + 1 : before - 1);
  return n.prefix ? target.get() : before;
});

register('AssignmentExpression', (m, n, s) => {
  if (n.operator === '=') { const v = evaluate(m, n.right, s); bindPattern({ m, scope: s, mode: 'assign' }, n.left, v); return v; }
  const target = readTarget(m, n.left, s);
  const op = n.operator.slice(0, -1);
  const current = target.get();
  // `a ||= b`, `a &&= b` and `a ??= b` only assign when needed.
  if (op === '&&' || op === '||' || op === '??') {
    const keep = op === '&&' ? !current : op === '||' ? !!current : current !== null && current !== undefined;
    if (keep) return current;
    const v = evaluate(m, n.right, s); target.set(v); return v;
  }
  const v = arithmetic(m, op, [current, evaluate(m, n.right, s)]);
  target.set(v);
  return v;
});
