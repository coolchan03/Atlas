/**
 * Size and speed budgets: each measured value (APK size in MB, bundle size in KB, cold start in ms) is checked against its maximum.
 * A value that was not measured is a violation too, so a missing number cannot pass silently. Pure: the build step measures and calls this.
 */

export interface Budget { name: string; max: number }

export interface BudgetViolation {
  name: string;
  /** The measured value, or null when nothing was measured for this budget. */
  measured: number | null;
  max: number;
}

export function budgetViolations(measured: Record<string, number>, budgets: Budget[]): BudgetViolation[] {
  const out: BudgetViolation[] = [];
  for (const b of budgets) {
    const value = measured[b.name];
    if (typeof value !== 'number' || !Number.isFinite(value)) out.push({ name: b.name, measured: null, max: b.max });
    else if (value > b.max) out.push({ name: b.name, measured: value, max: b.max });
  }
  return out;
}
