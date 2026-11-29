/**
 * The pieces the sandbox interpreter is built from: errors that say why code was stopped, the signals that carry return, break and
 * continue, and variable scopes. Nothing here touches the host: a scope only holds the values the running code made.
 */

export type ErrorKind = 'syntax' | 'runtime' | 'limit' | 'cancelled' | 'blocked';

/** Why model-written code was stopped or failed. `kind` says whether it was the code's own mistake or one of our limits. */
export class SandboxError extends Error {
  constructor(readonly kind: ErrorKind, message: string) { super(message); this.name = 'SandboxError'; }
}

/** Carries a `return` up to the function that made it. */
export class ReturnSignal { constructor(readonly value: unknown) {} }
export class BreakSignal {}
export class ContinueSignal {}
/** A value the running code `throw`s, so its own try/catch can catch it (our own errors are never catchable by it). */
export class ThrownValue { constructor(readonly value: unknown) {} }

type Kind = 'var' | 'let' | 'const';
interface Binding { value: unknown; kind: Kind }

export class Scope {
  private readonly vars = new Map<string, Binding>();
  constructor(readonly parent: Scope | null = null, readonly isFunction = false) {}

  private find(name: string): Scope | undefined {
    for (let s: Scope | null = this; s; s = s.parent) if (s.vars.has(name)) return s;
    return undefined;
  }
  has(name: string): boolean { return !!this.find(name); }
  get(name: string): unknown {
    const s = this.find(name);
    if (!s) throw new SandboxError('runtime', `${name} is not defined`);
    return s.vars.get(name)!.value;
  }
  /** The nearest function scope (where `var` lives). */
  private functionScope(): Scope { let s: Scope = this; while (!s.isFunction && s.parent) s = s.parent; return s; }
  declare(name: string, value: unknown, kind: Kind): void {
    const where = kind === 'var' ? this.functionScope() : this;
    const old = where.vars.get(name);
    if (old && kind !== 'var') throw new SandboxError('runtime', `${name} has already been declared`);
    where.vars.set(name, { value, kind });
  }
  set(name: string, value: unknown): void {
    const s = this.find(name);
    if (!s) throw new SandboxError('runtime', `${name} is not defined`);
    const b = s.vars.get(name)!;
    if (b.kind === 'const') throw new SandboxError('runtime', `Assignment to constant variable ${name}`);
    b.value = value;
  }
}
