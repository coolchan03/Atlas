/**
 * Contractor payments: totals what was paid to each payee in one year and flags payees at or over a threshold.
 * Pure, integer cents. The threshold is an input the person sets from their own jurisdiction's rule; this module
 * does not carry a legal figure.
 */
import { dayNumber } from './cents';

export interface ContractorPayment { payee: string; amountCents: number; date: string }

export interface PayeeTotal { payee: string; totalCents: number; count: number; flagged: boolean }

export interface ContractorReport {
  year: number;
  thresholdCents: number;
  payees: PayeeTotal[];
  /** Payments whose date is outside the year, left out of the totals. */
  outsideYear: number;
}

export function contractorReport(payments: readonly ContractorPayment[], year: number, thresholdCents: number): ContractorReport {
  if (!Number.isInteger(thresholdCents) || thresholdCents < 0) throw new Error('The threshold must be a whole number of cents.');
  // Payees are matched ignoring case and spacing; the name shown is the spelling of the first payment in the year.
  const totals = new Map<string, { payee: string; totalCents: number; count: number }>();
  let outsideYear = 0;
  for (const p of payments) {
    if (!Number.isInteger(p.amountCents)) throw new Error(`Amount for ${p.payee} must be whole cents.`);
    if (Number(p.date.slice(0, 4)) !== year) { outsideYear++; continue; }
    dayNumber(p.date); // throws on a malformed date
    const key = p.payee.trim().toLowerCase();
    const cur = totals.get(key) ?? { payee: p.payee.trim(), totalCents: 0, count: 0 };
    totals.set(key, { ...cur, totalCents: cur.totalCents + p.amountCents, count: cur.count + 1 });
  }
  const payees: PayeeTotal[] = [...totals.values()].map((t) => ({ payee: t.payee, totalCents: t.totalCents, count: t.count, flagged: t.totalCents >= thresholdCents }));
  payees.sort((a, b) => b.totalCents - a.totalCents || a.payee.localeCompare(b.payee));
  return { year, thresholdCents, payees, outsideYear };
}
