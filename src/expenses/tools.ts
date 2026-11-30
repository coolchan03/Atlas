/** The AI's tools for the expense list: add what was spent (from a receipt's checked data or what the person said), and ask for a month's totals. */
import type { ToolSpec } from '../aitools/types';
import { budgetStatus, dayKey, projection, upcoming } from './finance';
import { CATEGORIES, localDay, summarize, toCsv } from './ledger';
import { useExpenses } from './store';

const thisMonth = (): string => localDay(Date.now()).slice(0, 7);

export const EXPENSE_TOOLS: ToolSpec[] = [
  { name: 'finance_overview', description: 'Where this month stands against the budgets: spent and left per category, bills coming up in two weeks, and a labelled straight-line estimate for the month end.', tags: ['budget', 'finance', 'bills', 'how much left', 'overspending', 'monthly budget', 'upcoming bills', 'spending outlook'],
    input: {}, output: 'Budget lines, upcoming bills and the estimate.', permissions: ['compute'],
    run: () => { useExpenses.getState().applyBills(); const s = useExpenses.getState(); const now = Date.now(); const month = dayKey(now).slice(0, 7); return { month, budgets: budgetStatus(s.expenses, s.budgets, month), upcomingBills: upcoming(s.bills, now), monthEndEstimate: projection(s.expenses, month, now), note: 'The estimate is spent so far divided by days gone, times days in the month.' }; } },
  { name: 'expense_add', description: 'Add one expense to the expense list: where, how much, the date (YYYY-MM-DD, today if missing) and a category. Use it after reading a receipt with visual_receipt, using its checked total.', tags: ['expense', 'spent', 'receipt', 'spending', 'budget', 'track spending', 'add expense', 'purchase'],
    input: { merchant: { type: 'string', description: 'Where it was spent', required: true, maxLength: 60 }, amount: { type: 'number', description: 'How much', required: true }, date: { type: 'string', description: 'YYYY-MM-DD' }, category: { type: 'string', description: 'One of the categories', enum: [...CATEGORIES] }, note: { type: 'string', maxLength: 200 } },
    output: 'The id of the new entry.', permissions: ['compute'],
    run: (a) => { const r = useExpenses.getState().add({ merchant: a.merchant, amount: Number(a.amount), date: a.date ?? localDay(Date.now()), category: a.category ?? 'Other', note: a.note }); if ('error' in r) throw new Error(r.error); return r; } },
  { name: 'expense_summary', description: 'Totals for one month of the expense list, by category, with the change from the month before. Optionally the whole list as CSV. The numbers are sums of saved entries.', tags: ['expenses', 'monthly spending', 'how much did I spend', 'spending by category', 'budget', 'total spent', 'spending report'],
    input: { month: { type: 'string', description: 'YYYY-MM (this month if missing)' }, csv: { type: 'boolean', description: 'Also give every entry as CSV' } },
    output: 'Total, count, categories with shares, previous month total and percentage change.', permissions: ['compute'],
    run: (a) => { useExpenses.getState().applyBills(); const all = useExpenses.getState().expenses; const month = /^\d{4}-\d{2}$/.test(String(a.month ?? '')) ? String(a.month) : thisMonth(); return { ...summarize(all, month), ...(a.csv ? { csv: toCsv(all) } : {}) }; } },
];
