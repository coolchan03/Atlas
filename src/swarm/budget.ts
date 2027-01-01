/** Live swarm budget tracking with a preflight check before any worker starts. */
import { SwarmBudgetError, type SwarmBudgetKind } from './errors';
import type { SwarmBudget, SwarmBudgetSnapshot, SwarmTask, SwarmUsage, SwarmUsageEstimate } from './types';

export const DEFAULT_SWARM_BUDGET: SwarmBudget = {
  tokens: 1_000_000,
  costUsd: 100,
  toolCalls: 10_000,
  wallMs: 24 * 60 * 60 * 1000,
};

export function emptyUsage(): SwarmUsage {
  return { tokens: 0, costUsd: 0, toolCalls: 0, wallMs: 0 };
}

export function resolveSwarmBudget(limits: Partial<SwarmBudget> | undefined): SwarmBudget {
  const resolved: SwarmBudget = { ...DEFAULT_SWARM_BUDGET, ...(limits ?? {}) };
  for (const kind of ['tokens', 'costUsd', 'toolCalls', 'wallMs'] as const) {
    const value = resolved[kind];
    if (!Number.isFinite(value) || value <= 0) throw new SwarmBudgetError(kind, `Budget ${LABELS[kind]} must be a positive number.`, { limit: value });
  }
  return resolved;
}

export function estimateOf(usage?: SwarmUsageEstimate): SwarmUsage {
  const clean = (value: unknown): number => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  return {
    tokens: clean(usage?.tokens),
    costUsd: clean(usage?.costUsd),
    toolCalls: clean(usage?.toolCalls),
    wallMs: clean(usage?.wallMs),
  };
}

export function addUsage(a: SwarmUsage, b: SwarmUsageEstimate): SwarmUsage {
  const cleanB = estimateOf(b);
  const round = (n: number) => Math.round(n * 1_000_000) / 1_000_000;
  return {
    tokens: a.tokens + cleanB.tokens,
    costUsd: round(a.costUsd + cleanB.costUsd),
    toolCalls: a.toolCalls + cleanB.toolCalls,
    wallMs: a.wallMs + cleanB.wallMs,
  };
}

const LABELS: Record<Exclude<SwarmBudgetKind, 'preflight'>, string> = {
  tokens: 'tokens', costUsd: 'cost', toolCalls: 'tool calls', wallMs: 'wall time',
};


export function budgetExceededBy(limits: SwarmBudget, used: SwarmUsage): { kind: Exclude<SwarmBudgetKind, 'preflight'>; limit: number; used: number } | null {
  for (const kind of ['tokens', 'costUsd', 'toolCalls', 'wallMs'] as const) {
    if (used[kind] > limits[kind]) return { kind, limit: limits[kind], used: used[kind] };
  }
  return null;
}

export function budgetErrorFor(kind: Exclude<SwarmBudgetKind, 'preflight'>, limit: number, used: number): SwarmBudgetError {
  return new SwarmBudgetError(kind, `Swarm budget exceeded: ${LABELS[kind]} ${used} is over the limit of ${limit}.`, { limit, used });
}

export class SwarmBudgetTracker {
  readonly limits: SwarmBudget;
  private used: SwarmUsage = emptyUsage();
  private startedAt: number | undefined;
  private exceeded: string | undefined;
  private readonly now: () => number;

  constructor(limits: Partial<SwarmBudget> | undefined, now: () => number, initialUsed?: SwarmUsage) {
    this.now = now;
    this.limits = resolveSwarmBudget(limits);
    if (initialUsed) this.used = addUsage(emptyUsage(), initialUsed);
  }

  /** Refuses impossible graphs before any executor runs. */
  preflight(tasks: readonly SwarmTask[], alreadyDoneIds: ReadonlySet<string> = new Set()): void {
    const remaining = tasks.filter((task) => !alreadyDoneIds.has(task.id));
    const estimate = remaining.reduce((sum, task) => addUsage(sum, estimateOf(task.estimatedUsage)), emptyUsage());
    const projected = addUsage(this.used, estimate);
    if (projected.tokens > this.limits.tokens) {
      throw new SwarmBudgetError('preflight', `Estimated tokens (${projected.tokens}) exceed the run budget of ${this.limits.tokens}.`, { limit: this.limits.tokens, used: projected.tokens });
    }
    if (projected.costUsd > this.limits.costUsd) {
      throw new SwarmBudgetError('preflight', `Estimated cost (${projected.costUsd}) exceeds the run budget of ${this.limits.costUsd}.`, { limit: this.limits.costUsd, used: projected.costUsd });
    }
    if (projected.toolCalls > this.limits.toolCalls) {
      throw new SwarmBudgetError('preflight', `Estimated tool calls (${projected.toolCalls}) exceed the run budget of ${this.limits.toolCalls}.`, { limit: this.limits.toolCalls, used: projected.toolCalls });
    }
    if (projected.wallMs > this.limits.wallMs) {
      throw new SwarmBudgetError('preflight', `Estimated wall time (${projected.wallMs} ms) exceeds the run budget of ${this.limits.wallMs} ms.`, { limit: this.limits.wallMs, used: projected.wallMs });
    }
  }

  markStarted(at: number): void { this.startedAt = at; }

  /** Adds usage and throws at once when a limit is crossed. */
  add(usage: SwarmUsageEstimate): SwarmBudgetSnapshot {
    const next = addUsage(this.used, usage);
    this.used = next;
    const hit = budgetExceededBy(this.limits, this.withWall());
    if (hit) {
      const error = budgetErrorFor(hit.kind, hit.limit, hit.used);
      this.exceeded = error.message;
      throw error;
    }
    return this.snapshot();
  }

  /** Adds usage after a task already failed or was stopped; records the limit without throwing. */
  addQuietly(usage: SwarmUsageEstimate): void {
    this.used = addUsage(this.used, usage);
    const hit = budgetExceededBy(this.limits, this.withWall());
    if (hit) this.exceeded = budgetErrorFor(hit.kind, hit.limit, hit.used).message;
  }

  /** Checks the live wall clock; call this before launching another task. */
  check(now = this.now()): void {
    const hit = budgetExceededBy(this.limits, this.withWall(now));
    if (hit) {
      const error = budgetErrorFor(hit.kind, hit.limit, hit.used);
      this.exceeded = error.message;
      throw error;
    }
  }

  wallUsed(now = this.now()): number {
    return this.startedAt === undefined ? this.used.wallMs : this.used.wallMs + Math.max(0, now - this.startedAt);
  }

  private withWall(now = this.now()): SwarmUsage {
    return { ...this.used, wallMs: this.wallUsed(now) };
  }

  snapshot(now = this.now()): SwarmBudgetSnapshot {
    const used = this.withWall(now);
    const remaining: SwarmUsage = {
      tokens: Math.max(0, this.limits.tokens - used.tokens),
      costUsd: Math.max(0, Math.round((this.limits.costUsd - used.costUsd) * 1_000_000) / 1_000_000),
      toolCalls: Math.max(0, this.limits.toolCalls - used.toolCalls),
      wallMs: Math.max(0, this.limits.wallMs - used.wallMs),
    };
    return { limits: { ...this.limits }, used, remaining, ...(this.exceeded ? { exceeded: this.exceeded } : {}) };
  }

  markExceeded(message: string): void { this.exceeded = message; }
}
