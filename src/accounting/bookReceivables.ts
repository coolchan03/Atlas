import { bookDate, type LedgerBook } from './book';
import { decimalJournalAmount, type JournalInput } from './bookJournalPlan';
import { add, display, isZero, negate, rational, zero, type Rational } from './rational';

/**
 * Customer invoices and vendor bills, credit notes and payments, posted as ordinary balanced journals.
 * Every document is tagged in the memo of its control-account split (INV:, BILL:, CN:, BCN:, PMT:, PAY:)
 * so outstanding balances and aging come from the ledger itself, not from a second record.
 * All arithmetic is exact rational; a tax that does not land on a whole minor unit is refused, never rounded.
 */
export type Side = 'receivable' | 'payable';
export interface DocumentLine { description: string; accountId: string; amount: string; taxAccountId?: string; taxAmount?: string }
export interface DocumentInput { ref: string; date: string; currency: string; controlAccountId: string; party: string; lines: DocumentLine[]; appliesTo?: string }
export interface PaymentAllocation { ref: string; amount: string }
export interface PaymentInput { ref: string; date: string; currency: string; controlAccountId: string; bankAccountId: string; party: string; allocations: PaymentAllocation[] }
export interface AgingRow { ref: string; outstanding: string; daysOverdue: number; bucket: AgingBucket }
export type AgingBucket = 'current' | '1-30' | '31-60' | '61-90' | '90+';

const REF = /^[A-Za-z0-9][A-Za-z0-9-]{0,31}$/;
const MAX_LINES = 100;
const PREFIX: Record<Side, { doc: string; credit: string; payment: string }> = {
  receivable: { doc: 'INV', credit: 'CN', payment: 'PMT' },
  payable: { doc: 'BILL', credit: 'BCN', payment: 'PAY' },
};

function assert(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

function exact(text: string): Rational {
  return rational(decimalJournalAmount(text));
}

function decimal(value: Rational, label: string): string {
  const text = display(value);
  assert(!text.includes('/'), `${label} does not land on a whole minor unit. Enter the tax amount explicitly.`);
  return text;
}

function memoFor(prefix: string, ref: string): string {
  return `${prefix}:${ref}`;
}

function sumLines(lines: readonly DocumentLine[]): Rational {
  let total = zero();
  for (const line of lines) {
    total = add(total, exact(line.amount));
    if (line.taxAmount !== undefined) total = add(total, exact(line.taxAmount));
  }
  return total;
}

/** Tax computed exactly from a percentage. Refused unless it is a whole number of minor units. */
export function taxFromPercent(amount: string, percent: string, minorUnits = 2): string {
  const rate = exact(percent);
  const value = add(zero(), exact(amount));
  const tax = { n: value.n * rate.n, d: value.d * rate.d * BigInt(100) };
  const scaled = rational(`${tax.n}/${tax.d}`);
  const cents = { n: scaled.n * BigInt(10) ** BigInt(minorUnits), d: scaled.d };
  assert(cents.d === BigInt(1) || cents.n % cents.d === BigInt(0), 'The tax does not land on a whole minor unit. Enter the tax amount explicitly.');
  return decimal(scaled, 'The tax');
}

/**
 * Build the journal for an invoice or bill (side-specific), or for a credit note when `credit` is true.
 * Receivable invoice: debit control, credit each income line and tax. Payable bill is the mirror image.
 */
export function documentJournal(side: Side, input: DocumentInput, credit = false): JournalInput {
  assert(REF.test(input.ref), 'Use a reference of letters, digits and hyphens, up to 32 characters.');
  assert(/^CURRENCY:[A-Z]{3}$/.test(input.currency), 'Select a currency.');
  assert(input.lines.length >= 1 && input.lines.length <= MAX_LINES, 'Use between one and 100 lines.');
  assert(input.party.trim().length > 0 && input.party.length <= 256, 'Enter the customer or vendor.');
  const total = sumLines(input.lines);
  assert(!isZero(total), 'A document must have a non-zero total.');
  // A credit note is tagged with the invoice it reduces, so outstanding balances net it off automatically.
  const tag = credit
    ? memoFor(PREFIX[side].credit, (() => { assert(input.appliesTo && REF.test(input.appliesTo), 'A credit note must name the document it reduces.'); return input.appliesTo; })())
    : memoFor(PREFIX[side].doc, input.ref);
  // The control split carries the document tag and the total; each line carries its own amount.
  const controlAmount = side === 'receivable' ? total : negate(total);
  const splits: JournalInput['splits'] = [{ accountId: input.controlAccountId, amount: display(controlAmount), memo: tag }];
  for (const line of input.lines) {
    assert(line.accountId !== input.controlAccountId, 'A line cannot post to the control account.');
    const net = exact(line.amount);
    splits.push({ accountId: line.accountId, amount: display(side === 'receivable' ? negate(net) : net), memo: line.description });
    if (line.taxAmount !== undefined) {
      assert(line.taxAccountId, 'Choose the tax account for each taxed line.');
      const tax = exact(line.taxAmount);
      splits.push({ accountId: line.taxAccountId, amount: display(side === 'receivable' ? negate(tax) : tax), memo: `Tax ${input.ref}` });
    }
  }
  // Credit notes reverse the invoice direction on every split.
  const finalSplits = credit ? splits.map(s => ({ ...s, amount: display(negate(exact(s.amount))) })) : splits;
  return { date: bookDate(input.date), description: `${credit ? 'Credit note' : side === 'receivable' ? 'Invoice' : 'Bill'} ${input.ref} ${input.party.trim()}`, currency: input.currency, splits: finalSplits };
}

/** A payment or receipt. Each allocation must be positive and may not exceed what is still open on its reference. */
export function paymentJournal(side: Side, book: LedgerBook, input: PaymentInput): JournalInput {
  assert(REF.test(input.ref), 'Use a reference of letters, digits and hyphens, up to 32 characters.');
  assert(input.allocations.length >= 1 && input.allocations.length <= MAX_LINES, 'Allocate the payment to at least one document.');
  const open = outstandingByRef(book, side, input.controlAccountId);
  let total = zero();
  const seen = new Set<string>();
  const applied = input.allocations.map(a => {
    assert(!seen.has(a.ref), 'Each document can be allocated once per payment.');
    seen.add(a.ref);
    const amount = exact(a.amount);
    assert(amount.n > BigInt(0), 'Allocations must be positive.');
    const due = open.get(a.ref);
    assert(due !== undefined, `No open ${side === 'receivable' ? 'invoice' : 'bill'} ${a.ref}.`);
    assert(amount.n * due.d <= due.n * amount.d, `${a.ref} has less outstanding than the amount allocated.`);
    total = add(total, amount);
    return { ref: a.ref, amount: display(amount) };
  });
  const bankSide = side === 'receivable' ? total : negate(total);
  const splits: JournalInput['splits'] = [{ accountId: input.bankAccountId, amount: display(bankSide), memo: `${PREFIX[side].payment} ${input.party.trim()}` }];
  for (const a of applied) {
    const amount = exact(a.amount);
    splits.push({ accountId: input.controlAccountId, amount: display(side === 'receivable' ? negate(amount) : amount), memo: memoFor(PREFIX[side].payment, a.ref) });
  }
  assert(isZero(add(exact(splits[0].amount), splits.slice(1).reduce((s, x) => add(s, exact(x.amount)), zero()))), 'Payment does not balance.');
  return { date: bookDate(input.date), description: `${side === 'receivable' ? 'Receipt' : 'Payment'} ${input.ref} ${input.party.trim()}`, currency: input.currency, splits };
}

/**
 * Outstanding amount per reference, positive for money still owed (receivable) or to be paid (payable).
 * Documents and payments are read from control-account splits whose memo names the reference.
 */
export function outstandingByRef(book: LedgerBook, side: Side, controlAccountId: string): Map<string, Rational> {
  const balances = new Map<string, Rational>();
  const tagPattern = new RegExp(`^(${PREFIX[side].doc}|${PREFIX[side].credit}|${PREFIX[side].payment}):(.+)$`);
  for (const tx of book.transactions) {
    for (const split of tx.splits) {
      if (split.accountId !== controlAccountId) continue;
      const m = tagPattern.exec(split.memo);
      if (!m) continue;
      const ref = m[2];
      const value = rational(split.value);
      const prior = balances.get(ref) ?? zero();
      balances.set(ref, add(prior, value));
    }
  }
  const result = new Map<string, Rational>();
  for (const [ref, value] of balances) {
    const owed = side === 'receivable' ? value : negate(value);
    if (owed.n !== BigInt(0)) result.set(ref, owed);
  }
  return result;
}

/** Document date per reference (invoice or bill), read from the control-account split that tags it. */
export function documentDates(book: LedgerBook, side: Side, controlAccountId: string): Map<string, string> {
  const dates = new Map<string, string>();
  const tagPattern = new RegExp(`^${PREFIX[side].doc}:(.+)$`);
  for (const tx of book.transactions) {
    for (const split of tx.splits) {
      if (split.accountId !== controlAccountId) continue;
      const m = tagPattern.exec(split.memo);
      if (m) dates.set(m[1], tx.date);
    }
  }
  return dates;
}

/** Aging by days past due. `termsDays` and `asOf` come from the caller; due date is document date plus terms. */
export function agingReport(book: LedgerBook, side: Side, options: { controlAccountId: string; asOf: string; termsDays: Record<string, number> }): AgingRow[] {
  const { controlAccountId, asOf, termsDays } = options;
  const open = outstandingByRef(book, side, controlAccountId);
  const invoiceDate = documentDates(book, side, controlAccountId);
  const asOfMs = Date.parse(`${asOf}T00:00:00Z`);
  assert(Number.isFinite(asOfMs), 'Invalid as-of date.');
  return [...open.entries()].map(([ref, due]) => {
    const issued = invoiceDate.get(ref);
    const terms = termsDays[ref] ?? 0;
    const dueMs = issued ? Date.parse(`${issued.slice(0, 10)}T00:00:00Z`) + terms * 86400000 : asOfMs;
    const days = Math.floor((asOfMs - dueMs) / 86400000);
    const bucket: AgingBucket = days <= 0 ? 'current' : days <= 30 ? '1-30' : days <= 60 ? '31-60' : days <= 90 ? '61-90' : '90+';
    return { ref, outstanding: display(due), daysOverdue: Math.max(0, days), bucket };
  }).sort((a, b) => b.daysOverdue - a.daysOverdue || a.ref.localeCompare(b.ref));
}
