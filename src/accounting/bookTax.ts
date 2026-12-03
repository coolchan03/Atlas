import { decimalJournalAmount } from './bookJournalPlan';
import type { DocumentLine } from './bookReceivables';
import { taxFromPercent } from './bookReceivables';
import { add, display, negate, rational, type Rational } from './rational';

/**
 * Tax tables with dated rates. A rate applies to a document dated on or after its effective date, until the
 * next rate starts. Exclusive tax is added to the net amount; inclusive tax is already inside the gross amount.
 * Every amount is exact. A tax that does not land on whole cents is refused so the user enters it explicitly.
 */
export interface TaxRate { effectiveFrom: string; percent: string; mode: 'exclusive' | 'inclusive' }
export interface TaxTable { id: string; name: string; taxAccountId: string; rates: TaxRate[] }

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const PERCENT = /^\d{1,3}(\.\d{1,4})?$/;
const HUNDRED = BigInt(100);

function assert(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

/** Exact value of a decimal string such as "7.5" or "1250.00". */
function exact(text: string): Rational {
  return rational(decimalJournalAmount(text));
}

export function validateTaxTable(table: TaxTable): void {
  assert(table.name.trim().length > 0 && table.name.length <= 200, 'Name the tax table (up to 200 characters).');
  assert(table.rates.length >= 1 && table.rates.length <= 100, 'A tax table has between one and 100 rates.');
  table.rates.forEach((r, i) => {
    assert(DATE.test(r.effectiveFrom), 'Each rate needs an effective date (YYYY-MM-DD).');
    assert(PERCENT.test(r.percent) && Number(r.percent) <= 100, 'Enter a percentage from 0 to 100.');
    assert(r.mode === 'exclusive' || r.mode === 'inclusive', 'Choose exclusive or inclusive tax.');
    if (i > 0) assert(r.effectiveFrom > table.rates[i - 1].effectiveFrom, 'Rates must have increasing effective dates.');
  });
}

/** The rate in force on a date: the latest effective date on or before it. Refuses dates before the first rate. */
export function rateOn(table: TaxTable, date: string): TaxRate {
  validateTaxTable(table);
  assert(DATE.test(date), 'Invalid document date.');
  let found: TaxRate | undefined;
  for (const r of table.rates) if (r.effectiveFrom <= date) found = r;
  assert(found, `No rate in ${table.name} applies on ${date}.`);
  return found;
}

/** Render an exact amount as a decimal with at most two places, or refuse. */
function wholeCents(value: Rational, label: string): string {
  const text = display(value);
  assert(!text.includes('/') && (text.split('.')[1]?.length ?? 0) <= 2, `${label} does not land on whole cents. Enter the net and tax amounts explicitly.`);
  return text;
}

/**
 * Document line for a net amount (exclusive) or a gross amount (inclusive).
 * Exclusive: tax = net * p / 100. Inclusive: tax = gross * p / (100 + p), net = gross - tax.
 */
export function taxedLine(table: TaxTable, date: string, line: { description: string; accountId: string; amount: string }): DocumentLine {
  const { description, accountId, amount } = line;
  const rate = rateOn(table, date);
  if (rate.mode === 'exclusive') {
    return { description, accountId, amount, taxAccountId: table.taxAccountId, taxAmount: taxFromPercent(amount, rate.percent) };
  }
  const gross = exact(amount);
  const p = exact(rate.percent);
  // tax = gross * p / (100 + p) with p and gross held exactly as rationals.
  const onePlus = { n: HUNDRED * p.d + p.n, d: p.d };
  const tax = rational(`${gross.n * p.n}/${gross.d * onePlus.n}`);
  const taxText = wholeCents(tax, 'The inclusive tax');
  const net = add(gross, negate(tax));
  return { description, accountId, amount: wholeCents(net, 'The net amount'), taxAccountId: table.taxAccountId, taxAmount: taxText };
}
