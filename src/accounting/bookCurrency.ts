import type { LedgerBook } from './book';
import { add, display, ratio, rational, zero, type Rational } from './rational';
import { exactValue } from './bookLots';

/**
 * Multi-currency reporting. Each transaction has one currency, so totals are kept per currency and never summed
 * across currencies. Conversion to a reporting currency uses an explicit exchange rate. A missing rate is refused,
 * not assumed, and every conversion is exact.
 */
export interface ExchangeRate { from: string; to: string; rate: string; date: string }

const CURRENCY = /^CURRENCY:[A-Z]{3}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function assert(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

/** Sum of posted split values per transaction currency, through a date inclusive. */
export function totalsByCurrency(book: LedgerBook, through: string): Record<string, string> {
  assert(ISO_DATE.test(through), 'Enter a valid as-of date.');
  const sums = new Map<string, Rational>();
  for (const tx of book.transactions) {
    if (tx.date.slice(0, 10) > through) continue;
    for (const split of tx.splits) {
      sums.set(tx.currency, add(sums.get(tx.currency) ?? zero(), rational(split.value)));
    }
  }
  return Object.fromEntries([...sums].map(([currency, value]) => [currency, display(value)]));
}

/** Exact conversion. The rate is read from the most recent entry for the pair on or before the date. */
export function convertAmount(amount: string, rate: string): string {
  const value = exactValue(amount), factor = exactValue(rate);
  assert(factor.n > BigInt(0), 'An exchange rate must be positive.');
  return display(ratio(value.n * factor.n, value.d * factor.d));
}

/** Convert per-currency totals into one reporting currency. Refuses any currency with no rate to the target. */
export function convertTotals(totals: Record<string, string>, options: { target: string; rates: ExchangeRate[]; asOf: string }): string {
  const { target, rates, asOf } = options;
  assert(CURRENCY.test(target), 'Select a reporting currency.');
  assert(ISO_DATE.test(asOf), 'Enter a valid as-of date.');
  let sum = zero();
  for (const [currency, amount] of Object.entries(totals)) {
    if (currency === target) { sum = add(sum, exactValue(amount)); continue; }
    const rate = latestRate(rates, { from: currency, to: target }, asOf);
    sum = add(sum, exactValue(convertAmount(amount, rate)));
  }
  return display(sum);
}

function latestRate(rates: ExchangeRate[], pair: { from: string; to: string }, asOf: string): string {
  const { from, to } = pair;
  let best: ExchangeRate | undefined;
  for (const r of rates) {
    if (r.from !== from || r.to !== to || r.date > asOf) continue;
    if (!best || r.date > best.date) best = r;
  }
  assert(best, `No ${from.replace('CURRENCY:', '')} to ${to.replace('CURRENCY:', '')} rate is recorded on or before ${asOf}.`);
  return best.rate;
}
