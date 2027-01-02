/** Named errors so callers and the monitor can tell a retryable failure from a policy refusal. */

export class SwarmError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class SwarmConfigError extends SwarmError {}
export class SwarmGraphError extends SwarmError {}
export class SwarmMemoryError extends SwarmError {}
export class SwarmPermissionError extends SwarmError {}
export class SwarmAbortError extends SwarmError {
  constructor(message = 'Swarm run stopped.') { super(message); }
}
export class SwarmTimeoutError extends SwarmError {
  constructor(message: string) { super(message); }
}

export type SwarmBudgetKind = 'tokens' | 'costUsd' | 'toolCalls' | 'wallMs' | 'preflight';

export class SwarmBudgetError extends SwarmError {
  readonly kind: SwarmBudgetKind;
  readonly limit?: number;
  readonly used?: number;
  constructor(kind: SwarmBudgetKind, message: string, detail?: { limit?: number; used?: number }) {
    super(message);
    this.kind = kind;
    this.limit = detail?.limit;
    this.used = detail?.used;
  }
}
