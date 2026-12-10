import { startsLikeFormula } from '../utils/controlCharacters';
import { accountPath, bookDate, type LedgerBook } from './book';
import { add, display, negate, rational, sign, zero, type Rational } from './rational';

export interface Period { from: string; through: string }
export function period(from: string, through: string): Period {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(through) || bookDate(from) > bookDate(through)) throw new Error('Choose valid start and end dates.');
  return { from, through };
}
interface Totals { opening: Rational; debit: Rational; credit: Rational }
const empty = (): Totals => ({ opening: zero(), debit: zero(), credit: zero() });
export interface TrialRow { accountId: string; name: string; type: string; currency: string; opening: string; debit: string; credit: string; ending: string }
export interface ProfitRow { currency: string; income: string; expenses: string; net: string }
export interface LedgerReport { rows: TrialRow[]; profit: ProfitRow[]; transactions: number; issues: string[] }

export function ledgerReport(book: LedgerBook, range: Period): LedgerReport {
  period(range.from, range.through);
  const accounts = new Map(book.accounts.map(a => [a.id, a]));
  const groups = new Map<string, { accountId: string; currency: string; amounts: Totals }>();
  let count = 0;
  for (const t of book.transactions) {
    if (t.date > range.through) continue;
    const opening = t.date < range.from;
    if (!opening) count++;
    for (const s of t.splits) {
      const key = JSON.stringify([s.accountId, t.currency]);
      let group = groups.get(key);
      if (!group) { group = { accountId: s.accountId, currency: t.currency, amounts: empty() }; groups.set(key, group); }
      const a = group.amounts, v = rational(s.value);
      if (opening) a.opening = add(a.opening, v);
      else if (sign(v) >= 0) a.debit = add(a.debit, v);
      else a.credit = add(a.credit, negate(v));
    }
  }
  const profits = new Map<string, { income: Rational; expense: Rational }>();
  const rows: TrialRow[] = [];
  for (const g of groups.values()) {
    const account = accounts.get(g.accountId)!;
    const a = g.amounts, net = add(a.debit, negate(a.credit));
    rows.push({ accountId: account.id, name: accountPath(account, accounts), type: account.type, currency: g.currency,
      opening: display(a.opening), debit: display(a.debit), credit: display(a.credit), ending: display(add(a.opening, net)) });
    if (!profits.has(g.currency)) profits.set(g.currency, { income: zero(), expense: zero() });
    const p = profits.get(g.currency)!;
    if (account.type === 'INCOME') p.income = add(p.income, negate(net));
    if (account.type === 'EXPENSE') p.expense = add(p.expense, net);
  }
  rows.sort((a, b) => a.currency.localeCompare(b.currency) || a.name.localeCompare(b.name));
  return { rows, transactions: count, issues: book.issues.slice(), profit: [...profits].map(([currency, p]) => ({
    currency, income: display(p.income), expenses: display(p.expense), net: display(add(p.income, negate(p.expense))),
  })) };
}
export interface RegisterRow { date: string; transactionId: string; splitId: string; description: string; memo: string; currency: string; value: string; commodity: string; quantity: string; running: string; reconciled: string }
export function accountRegister(book: LedgerBook, accountId: string, range: Period): RegisterRow[] {
  period(range.from, range.through);
  const a = book.accounts.find(x => x.id === accountId);
  if (!a || a.type === 'ROOT') throw new Error('Choose a posting account.');
  let running = zero();
  const rows: RegisterRow[] = [];
  const ordered = book.transactions.slice().sort((x, y) => x.date.localeCompare(y.date) || x.id.localeCompare(y.id));
  for (const t of ordered) {
    if (t.date > range.through) break;
    for (const s of t.splits) {
      if (s.accountId !== a.id) continue;
      running = add(running, rational(s.quantity));
      if (t.date < range.from) continue;
      rows.push({ date: t.date, transactionId: t.id, splitId: s.id, description: t.description, memo: s.memo, currency: t.currency,
        value: display(rational(s.value)), commodity: a.commodity, quantity: display(rational(s.quantity)), running: display(running), reconciled: s.reconciled });
    }
  }
  return rows;
}
/** Quote all cells and prevent document-origin formula injection. Exact numeric columns remain numeric. */
function cell(value: string): string {
  const guarded = startsLikeFormula(value) && !/^-?\d+(?:\.\d+)?$/.test(value) ? `'${value}` : value;
  return `"${guarded.replace(/"/g, '""')}"`;
}
export function ledgerCsv<T extends object>(rows: T[], keys: (keyof T)[]): string {
  const lines = [keys.map(k => cell(String(k))).join(','), ...rows.map(r => keys.map(k => cell(String(r[k] ?? ''))).join(','))];
  return `${lines.join('\n')}\n`;
}
