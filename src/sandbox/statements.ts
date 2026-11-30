/**
 * Handlers for the statements the sandbox understands: variables, blocks, conditions, loops, switch, return, throw and try/catch.
 * An error raised by the code's own `throw` (or a plain mistake such as reading a missing name) can be caught by its try/catch; one of
 * our own limits (steps, time, size, blocked access) cannot, so code can never catch the thing that stops it.
 */
import { bindPattern, hoistFunctions } from './functions';
import { evaluate, register, type Machine, type Node } from './machine';
import { BreakSignal, ContinueSignal, ReturnSignal, SandboxError, Scope, ThrownValue } from './scope';

/** Runs the statements of a block in a scope of its own. */
function runBlock(m: Machine, body: Node[], parent: Scope): void {
  const scope = new Scope(parent);
  hoistFunctions(m, body, scope);
  for (const st of body) evaluate(m, st, scope);
}

/** What a loop body asked for: to stop the loop, or to go on with the next round. `return` and errors pass through. */
function runBody(m: Machine, body: Node, scope: Scope): 'break' | undefined {
  try { evaluate(m, body, scope); } catch (e) {
    if (e instanceof BreakSignal) return 'break';
    if (e instanceof ContinueSignal) return undefined;
    throw e;
  }
  return undefined;
}

register('EmptyStatement', () => undefined);
register('ExpressionStatement', (m, n, s) => evaluate(m, n.expression, s));
register('FunctionDeclaration', () => undefined); // already declared when its block started
register('BlockStatement', (m, n, s) => runBlock(m, n.body, s));
register('ReturnStatement', (m, n, s) => { throw new ReturnSignal(n.argument ? evaluate(m, n.argument, s) : undefined); });
register('BreakStatement', () => { throw new BreakSignal(); });
register('ContinueStatement', () => { throw new ContinueSignal(); });
register('ThrowStatement', (m, n, s) => { throw new ThrownValue(evaluate(m, n.argument, s)); });

register('VariableDeclaration', (m, n, s) => {
  for (const d of n.declarations) {
    // `var x;` again does not wipe an `x` that already has a value.
    if (n.kind === 'var' && !d.init && d.id.type === 'Identifier' && s.has(d.id.name)) continue;
    bindPattern({ m, scope: s, mode: n.kind }, d.id, d.init ? evaluate(m, d.init, s) : undefined);
  }
});

register('IfStatement', (m, n, s) => {
  if (evaluate(m, n.test, s)) evaluate(m, n.consequent, s);
  else if (n.alternate) evaluate(m, n.alternate, s);
});

register('WhileStatement', (m, n, s) => { while (evaluate(m, n.test, s)) if (runBody(m, n.body, s) === 'break') break; });
register('DoWhileStatement', (m, n, s) => { do { if (runBody(m, n.body, s) === 'break') break; } while (evaluate(m, n.test, s)); });

/** A fresh copy of a loop's `let` variables for each round, so a function made in one round keeps that round's value. */
function nextRound(parent: Scope, from: Scope, names: string[]): Scope {
  const round = new Scope(parent);
  for (const name of names) round.declare(name, from.get(name), 'let');
  return round;
}

register('ForStatement', (m, n, s) => {
  const first = new Scope(s);
  if (n.init) evaluate(m, n.init, first);
  const names: string[] = n.init?.type === 'VariableDeclaration' && n.init.kind !== 'var' ? n.init.declarations.flatMap((d: Node) => (d.id.type === 'Identifier' ? [d.id.name] : [])) : [];
  let round = nextRound(s, first, names);
  while (!n.test || evaluate(m, n.test, round)) {
    if (runBody(m, n.body, round) === 'break') break;
    round = nextRound(s, round, names);
    if (n.update) evaluate(m, n.update, round);
  }
});

/** Binds the loop variable of `for (x of ...)` or `for (x in ...)` in a scope for one round. */
function eachRound(m: Machine, n: Node, loop: { scope: Scope; items: Iterable<unknown> }): void {
  for (const item of loop.items) {
    const round = new Scope(loop.scope);
    if (n.left.type === 'VariableDeclaration') bindPattern({ m, scope: round, mode: n.left.kind }, n.left.declarations[0].id, item);
    else bindPattern({ m, scope: round, mode: 'assign' }, n.left, item);
    if (runBody(m, n.body, round) === 'break') break;
  }
}
register('ForOfStatement', (m, n, s) => {
  const source = evaluate(m, n.right, s);
  if (source === null || source === undefined || typeof (source as Iterable<unknown>)[Symbol.iterator] !== 'function') throw new SandboxError('runtime', 'That value cannot be looped over with for...of');
  eachRound(m, n, { scope: s, items: source as Iterable<unknown> });
});
register('ForInStatement', (m, n, s) => {
  const source = evaluate(m, n.right, s);
  eachRound(m, n, { scope: s, items: source === null || source === undefined ? [] : Object.keys(Object(source)) });
});

register('SwitchStatement', (m, n, s) => {
  const value = evaluate(m, n.discriminant, s);
  const scope = new Scope(s);
  const start = n.cases.findIndex((c: Node) => c.test && evaluate(m, c.test, scope) === value);
  const from = start >= 0 ? start : n.cases.findIndex((c: Node) => !c.test);
  if (from < 0) return;
  try {
    for (const c of n.cases.slice(from)) for (const st of c.consequent) evaluate(m, st, scope);
  } catch (e) { if (!(e instanceof BreakSignal)) throw e; }
});

/** Errors the code's own try/catch may catch: what it threw, and its own plain mistakes. Never our limits. */
function caught(e: unknown): { value: unknown } | null {
  if (e instanceof ThrownValue) return { value: e.value };
  if (e instanceof SandboxError) return e.kind === 'runtime' ? { value: new Error(e.message) } : null;
  return e instanceof Error ? { value: e } : null;
}

register('TryStatement', (m, n, s) => {
  try {
    try { evaluate(m, n.block, s); } catch (e) {
      const hit = n.handler ? caught(e) : null;
      if (!hit) throw e;
      const scope = new Scope(s);
      if (n.handler.param) bindPattern({ m, scope, mode: 'let' }, n.handler.param, hit.value);
      evaluate(m, n.handler.body, scope);
    }
  } finally {
    if (n.finalizer) evaluate(m, n.finalizer, s);
  }
});
