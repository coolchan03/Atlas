import type { LedgerBook } from './book';
import { add, display, negate, rational, zero, type Rational } from './rational';

/**
 * Budget versus actual for income and expense accounts. Budgets are entered as exact decimal amounts per
 * period and compared with the ledger's posted activity in the same period. Nothing is rounded.
 */
export interface BudgetLine { accountId: string; amounts: string[] }
export interface Budget { id: string; name: string; currency: string; periodStarts: string[]; lines: BudgetLine[] }
export interface BudgetRow { accountId: string; name: string; period: number; budget: string; actual: string; variance: string; overBudget: boolean }

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_PERIODS = 60;
const MAX_LINES = 500;

function assert(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

function decimal(text: string): Rational {
  assert(/^-?\d{1,15}(\.\d{1,9})?$/.test(text), 'Enter a decimal budget amount, for example 1250.00.');
  const [whole, frac = ''] = text.split('.');
  const negative = whole.startsWith('-');
  const digits = BigInt(whole.replace('-', '') + frac);
  const d = BigInt(10) ** BigInt(frac.length);
  return rational(`${negative ? -digits : digits}/${d}`);
}

/** Validate the budget structure before any comparison. Periods must be strictly increasing calendar dates. */
export function validateBudget(budget: Budget): void {
  assert(budget.id.trim().length > 0 && budget.name.trim().length > 0 && budget.name.length <= 200, 'Name the budget (up to 200 characters).');
  assert(/^CURRENCY:[A-Z]{3}$/.test(budget.currency), 'Select a currency.');
  assert(budget.periodStarts.length >= 1 && budget.periodStarts.length <= MAX_PERIODS, 'A budget covers between one and 60 periods.');
  budget.periodStarts.forEach((p, i) => {
    assert(DATE.test(p), 'Each period starts on a date (YYYY-MM-DD).');
    if (i > 0) assert(p > budget.periodStarts[i - 1], 'Period starts must increase.');
  });
  assert(budget.lines.length >= 1 && budget.lines.length <= MAX_LINES, 'A budget has between one and 500 lines.');
  const seen = new Set<string>();
  for (const line of budget.lines) {
    assert(!seen.has(line.accountId), 'Each account can appear once in a budget.');
    seen.add(line.accountId);
    assert(line.amounts.length === budget.periodStarts.length, 'Each line needs one amount per period.');
    line.amounts.forEach(decimal);
  }
}

/** Activity per account in each period: posted split values summed exactly, period = [start, nextStart). */
function activity(book: LedgerBook, budget: Budget): Map<string, Rational[]> {
  const out = new Map<string, Rational[]>();
  const starts = budget.periodStarts;
  const period = (date: string): number => {
    let index = -1;
    for (let i = 0; i < starts.length; i++) if (date >= starts[i]) index = i;
    return index;
  };
  for (const tx of book.transactions) {
    if (tx.currency !== budget.currency) continue;
    const p = period(tx.date.slice(0, 10));
    if (p < 0) continue;
    for (const split of tx.splits) {
      const row = out.get(split.accountId) ?? starts.map(() => zero());
      row[p] = add(row[p], rational(split.value));
      out.set(split.accountId, row);
    }
  }
  return out;
}

/**
 * Rows for each budget line and period. For expenses, over budget means actual above plan.
 * For income, over budget means a shortfall: actual below plan. Variance is always actual minus plan.
 */
export function budgetVersusActual(book: LedgerBook, budget: Budget): BudgetRow[] {
  validateBudget(budget);
  const byId = new Map(book.accounts.map(a => [a.id, a]));
  const actuals = activity(book, budget);
  const rows: BudgetRow[] = [];
  for (const line of budget.lines) {
    const account = byId.get(line.accountId);
    assert(account, 'A budget line names an account that is not in the book.');
    const isIncome = account.type === 'INCOME';
    const sums = actuals.get(line.accountId) ?? budget.periodStarts.map(() => zero());
    line.amounts.forEach((amount, period) => {
      const planned = decimal(amount);
      // Expense accounts carry debits as positive values; income accounts carry credits as negative values.
      const actual = isIncome ? negate(sums[period]) : sums[period];
      const variance = add(actual, negate(planned));
      rows.push({
        accountId: line.accountId, name: account.name, period, budget: display(planned), actual: display(actual),
        variance: display(variance), overBudget: isIncome ? variance.n < BigInt(0) : variance.n > BigInt(0),
      });
    });
  }
  return rows;
}
