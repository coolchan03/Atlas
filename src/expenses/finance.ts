/**
 * Budgets, recurring bills and a month outlook, counted from the saved expenses. A budget is a monthly limit per category; a bill is
 * something that repeats on a day of the month and is added to the list once that day has come. The month-end figure is a straight-line
 * estimate (spent so far divided by days gone, times days in the month) and is labelled as an estimate everywhere it is shown.
 */
import { monthOf, summarize, type Expense } from './ledger';

export interface Bill { id: string; name: string; amount: number; /** Day of the month, 1 to 28 (so every month has it). */ day: number; category: string; /** The day it was added (YYYY-MM-DD): earlier instances are not filled in, so rent already entered by hand is not counted twice. */ startsOn?: string }

export const dayKey = (now: number): string => { const d = new Date(now); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const monthKey = (now: number): string => dayKey(now).slice(0, 7);
const pad = (n: number): string => String(n).padStart(2, '0');

/** Bill instances that have come due this month or last month and were not added before (`applied` holds "billId:YYYY-MM"). */
export function billsDue(bills: Bill[], applied: string[], now: number): Array<{ bill: Bill; month: string; date: string }> {
  const d = new Date(now);
  const months = [new Date(d.getFullYear(), d.getMonth() - 1, 1), new Date(d.getFullYear(), d.getMonth(), 1)].map((x) => `${x.getFullYear()}-${pad(x.getMonth() + 1)}`);
  const today = dayKey(now);
  const seen = new Set(applied);
  return months.flatMap((month) => bills.map((bill) => ({ bill, month, date: `${month}-${pad(bill.day)}` }))).filter((x) => x.date <= today && x.date >= (x.bill.startsOn ?? '') && !seen.has(`${x.bill.id}:${x.month}`));
}

export const toExpense = (x: { bill: Bill; date: string }): Omit<Expense, 'id'> => ({ date: x.date, merchant: x.bill.name, category: x.bill.category, amount: x.bill.amount, note: 'recurring bill' });

/** Bills coming up in the next `days` days (this month's day if it is still ahead, else next month's). */
export function upcoming(bills: Bill[], now: number, days = 14): Array<{ name: string; amount: number; date: string }> {
  const d = new Date(now);
  const end = dayKey(now + days * 864e5);
  const today = dayKey(now);
  return bills.map((b) => { const this_ = `${monthKey(now)}-${pad(b.day)}`; const next = new Date(d.getFullYear(), d.getMonth() + 1, b.day); return { name: b.name, amount: b.amount, date: this_ >= today ? this_ : dayKey(next.getTime()) }; })
    .filter((x) => x.date >= today && x.date <= end).sort((a, b) => a.date.localeCompare(b.date));
}

export interface BudgetLine { category: string; limit: number; spent: number; left: number; percent: number; state: 'ok' | 'near' | 'over' }

export function budgetStatus(expenses: Expense[], budgets: Record<string, number>, month: string): BudgetLine[] {
  const sums = new Map(summarize(expenses, month).byCategory.map((c) => [c.category, c.total]));
  return Object.entries(budgets).filter(([, v]) => v > 0).map(([category, limit]) => {
    const spent = sums.get(category) ?? 0;
    const percent = Math.round((spent / limit) * 100);
    return { category, limit, spent, left: Math.round((limit - spent) * 100) / 100, percent, state: spent > limit ? 'over' as const : percent >= 80 ? 'near' as const : 'ok' as const };
  }).sort((a, b) => b.percent - a.percent);
}

/** A straight-line guess for the whole month, only for the current month and once at least three days have passed. */
export function projection(expenses: Expense[], month: string, now: number): number | null {
  if (monthOf(dayKey(now)) !== month) return null;
  const d = new Date(now);
  const elapsed = d.getDate();
  if (elapsed < 3) return null;
  const total = summarize(expenses, month).total;
  return Math.round((total / elapsed) * new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() * 100) / 100;
}

export function topMerchants(expenses: Expense[], month: string, n = 5): Array<{ merchant: string; total: number; count: number }> {
  const by = new Map<string, { total: number; count: number }>();
  for (const e of expenses.filter((x) => monthOf(x.date) === month)) { const k = e.merchant.trim(); const v = by.get(k) ?? { total: 0, count: 0 }; by.set(k, { total: v.total + e.amount, count: v.count + 1 }); }
  return [...by].map(([merchant, v]) => ({ merchant, total: Math.round(v.total * 100) / 100, count: v.count })).sort((a, b) => b.total - a.total).slice(0, n);
}
