import type { LedgerBook } from './book';
import { add, display, negate, ratio, rational, sign, zero, type Rational } from './rational';

/**
 * Cash-basis income next to accrual income, for the receivables control account.
 * Accrual: income posted on invoices and credit notes dated in the period.
 * Cash: each payment recognizes its share of an invoice's income on the payment date, where the share is the
 * payment divided by the invoice's gross total. Unallocated receipts recognize nothing. Every value is exact.
 */
export interface CashBasisRow { accountId: string; name: string; accrual: string; cash: string; difference: string }

const TAG = /^(INV|CN|PMT):(.+)$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

interface Billing { gross: Rational; income: Map<string, Rational> }
interface Payment { ref: string; date: string; amount: Rational }

function assert(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

const mul = (a: Rational, b: Rational): Rational => ratio(a.n * b.n, a.d * b.d);
const div = (a: Rational, b: Rational): Rational => ratio(a.n * b.d, a.d * b.n);

/** Income per account in each billed reference, and the gross billed, from invoice and credit-note postings. */
function billings(book: LedgerBook, controlAccountId: string, incomeIds: Set<string>): Map<string, Billing> {
  const byRef = new Map<string, Billing>();
  for (const tx of book.transactions) {
    const control = tx.splits.find(s => s.accountId === controlAccountId && TAG.test(s.memo) && !s.memo.startsWith('PMT:'));
    if (!control) continue;
    const ref = TAG.exec(control.memo)![2];
    const billing = byRef.get(ref) ?? { gross: zero(), income: new Map<string, Rational>() };
    billing.gross = add(billing.gross, rational(control.value));
    for (const split of tx.splits) {
      if (!incomeIds.has(split.accountId)) continue;
      billing.income.set(split.accountId, add(billing.income.get(split.accountId) ?? zero(), negate(rational(split.value))));
    }
    byRef.set(ref, billing);
  }
  return byRef;
}

function payments(book: LedgerBook, controlAccountId: string): Payment[] {
  const out: Payment[] = [];
  for (const tx of book.transactions) {
    for (const split of tx.splits) {
      if (split.accountId !== controlAccountId || !split.memo.startsWith('PMT:')) continue;
      out.push({ ref: split.memo.slice(4), date: tx.date.slice(0, 10), amount: negate(rational(split.value)) });
    }
  }
  return out;
}

/** Cash and accrual income per income account for postings dated in [from, through]. */
export function cashBasisIncome(book: LedgerBook, options: { controlAccountId: string; from: string; through: string }): CashBasisRow[] {
  const { controlAccountId, from, through } = options;
  assert(ISO_DATE.test(from) && ISO_DATE.test(through) && from <= through, 'Enter a valid reporting period.');
  const incomeAccounts = book.accounts.filter(a => a.type === 'INCOME');
  const incomeIds = new Set(incomeAccounts.map(a => a.id));
  const byRef = billings(book, controlAccountId, incomeIds);
  const inPeriod = (date: string) => date >= from && date <= through;
  const accrual = new Map<string, Rational>();
  for (const tx of book.transactions) {
    if (!inPeriod(tx.date.slice(0, 10))) continue;
    if (!tx.splits.some(s => s.accountId === controlAccountId && TAG.test(s.memo) && !s.memo.startsWith('PMT:'))) continue;
    for (const split of tx.splits) {
      if (!incomeIds.has(split.accountId)) continue;
      accrual.set(split.accountId, add(accrual.get(split.accountId) ?? zero(), negate(rational(split.value))));
    }
  }
  const cash = new Map<string, Rational>();
  for (const payment of payments(book, controlAccountId)) {
    if (!inPeriod(payment.date)) continue;
    const billing = byRef.get(payment.ref);
    if (!billing || sign(billing.gross) <= 0) continue;
    const share = div(payment.amount, billing.gross);
    for (const [accountId, income] of billing.income) cash.set(accountId, add(cash.get(accountId) ?? zero(), mul(income, share)));
  }
  return incomeAccounts
    .filter(a => accrual.has(a.id) || cash.has(a.id))
    .map(a => {
      const acc = accrual.get(a.id) ?? zero();
      const cashValue = cash.get(a.id) ?? zero();
      return { accountId: a.id, name: a.name, accrual: display(acc), cash: display(cashValue), difference: display(add(acc, negate(cashValue))) };
    })
    .sort((x, y) => x.name.localeCompare(y.name));
}
