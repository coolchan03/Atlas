/**
 * Limits for a role: time, number of actions and spending, each with a hard maximum, and a stop button that always wins. The runner
 * asks before each step. Any limit reached or passed stops the role, and so does a limit that is missing or not a number, so a bad
 * setting fails closed. Spending is in cents, to avoid rounding. Pure.
 */

export interface RoleLimits { maxMinutes: number; maxActions: number; maxSpendCents: number }

export interface RoleUsage { minutes: number; actions: number; spendCents: number; stopped: boolean }

export type LimitVerdict =
  | { ok: true }
  | { ok: false; reason: 'stopped' | 'invalid-limits' | 'time' | 'actions' | 'spend' };

const validLimit = (n: number): boolean => Number.isFinite(n) && n >= 0;

export function checkRoleLimit(usage: RoleUsage, limits: RoleLimits): LimitVerdict {
  if (usage.stopped) return { ok: false, reason: 'stopped' };
  if (![limits.maxMinutes, limits.maxActions, limits.maxSpendCents].every(validLimit)) return { ok: false, reason: 'invalid-limits' };
  if (usage.minutes >= limits.maxMinutes) return { ok: false, reason: 'time' };
  if (usage.actions >= limits.maxActions) return { ok: false, reason: 'actions' };
  if (usage.spendCents >= limits.maxSpendCents) return { ok: false, reason: 'spend' };
  return { ok: true };
}
