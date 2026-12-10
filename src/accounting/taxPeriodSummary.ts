import type { LedgerBook } from './book';
import { ledgerReport, period, type Period } from './reports';
import { add, display, negate, rational, sign, zero, type Rational } from './rational';

/**
 * Tax-period summary built from the categorized ledger: income, expenses and tax collected per currency for a period.
 * The totals are summed directly from the postings, then checked against the ledger report. A summary whose totals
 * do not match the ledger, or whose debits and credits do not balance, is refused rather than shown.
 */
export interface PeriodCategory { type: string; currency: string; debit: string; credit: string; net: string }
export interface TaxPeriodSummary { currency: string; income: string; expenses: string; net: string; taxCollected: string; categories: PeriodCategory[] }

interface Bucket { currency: string; type: string; debit: Rational; credit: Rational }

const bucketKey = (currency: string, type: string) => `${currency}\u0000${type}`;

function addTo(buckets: Map<string, Bucket>, target: { currency: string; type: string }, value: Rational): void {
  const { currency, type } = target;
  const k = bucketKey(currency, type);
  const row = buckets.get(k) ?? { currency, type, debit: zero(), credit: zero() };
  if (sign(value) >= 0) row.debit = add(row.debit, value);
  else row.credit = add(row.credit, negate(value));
  buckets.set(k, row);
}

export function taxPeriodSummary(book: LedgerBook, range: Period, taxAccountIds: readonly string[]): TaxPeriodSummary[] {
  period(range.from, range.through);
  const accounts = new Map(book.accounts.map(a => [a.id, a]));
  const tax = new Set(taxAccountIds);
  const buckets = new Map<string, Bucket>();
  const taxByCurrency = new Map<string, Rational>();
  for (const t of book.transactions) {
    if (t.date < range.from || t.date > range.through) continue;
    for (const s of t.splits) {
      const account = accounts.get(s.accountId);
      if (!account) throw new Error('A posting refers to an account that is not in the book.');
      const value = rational(s.value);
      addTo(buckets, { currency: t.currency, type: account.type }, value);
      if (tax.has(s.accountId)) taxByCurrency.set(t.currency, add(taxByCurrency.get(t.currency) ?? zero(), negate(value)));
    }
  }
  const ledger = ledgerReport(book, range).profit;
  const rows = [...buckets.values()];
  const currencies = [...new Set(rows.map(r => r.currency))].sort();
  return currencies.map(currency => {
    const mine = rows.filter(r => r.currency === currency);
    const debit = mine.reduce((sum, r) => add(sum, r.debit), zero());
    const credit = mine.reduce((sum, r) => add(sum, r.credit), zero());
    const net = (type: string) => mine.filter(r => r.type === type).reduce((sum, r) => add(sum, add(r.debit, negate(r.credit))), zero());
    const income = negate(net('INCOME')), expenses = net('EXPENSE');
    const profit = ledger.find(p => p.currency === currency);
    const matches = sign(add(debit, negate(credit))) === 0 && profit !== undefined
      && profit.income === display(income) && profit.expenses === display(expenses);
    if (!matches) throw new Error(`The ${currency} tax-period totals do not match the ledger.`);
    return {
      currency,
      income: display(income),
      expenses: display(expenses),
      net: display(add(income, negate(expenses))),
      taxCollected: display(taxByCurrency.get(currency) ?? zero()),
      categories: mine.map(r => ({ type: r.type, currency, debit: display(r.debit), credit: display(r.credit), net: display(add(r.debit, negate(r.credit))) })),
    };
  });
}
