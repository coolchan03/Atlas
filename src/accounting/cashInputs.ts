import type { LedgerBook } from './book';
import { documentDates, outstandingByRef, type Side } from './bookReceivables';
import { display } from './rational';
import { dayNumber, isoOfDay, toCents } from './cents';
import type { ForecastInput, OpenItem } from './cashForecast';

/** Days from document date to due date. Same assumption as the aging view. */
export const CASH_TERMS_DAYS = 30;
const CONTROL_TYPE: Record<Side, string> = { receivable: 'RECEIVABLE', payable: 'PAYABLE' };

/** The book's receivable or payable control account, or '' when the book has none. */
export function controlAccountId(book: LedgerBook, side: Side): string {
  return book.accounts.find((a) => a.type === CONTROL_TYPE[side])?.id ?? '';
}

/**
 * Open invoices (receivable) or bills (payable) as cash items. Due date is the document date plus the terms.
 * An open item with no document date is due on `asOf`. Amounts that do not land on a whole cent are left out, never rounded.
 */
export function openCashItems(book: LedgerBook, side: Side, asOf: string): OpenItem[] {
  const controlId = controlAccountId(book, side);
  if (!controlId) return [];
  const dates = documentDates(book, side, controlId);
  const items: OpenItem[] = [];
  for (const [ref, owed] of outstandingByRef(book, side, controlId)) {
    const text = display(owed);
    if (text.includes('/')) continue;
    const issued = dates.get(ref);
    const dueDate = issued ? isoOfDay(dayNumber(issued.slice(0, 10)) + CASH_TERMS_DAYS) : asOf;
    items.push({ id: ref, dueDate, amount: toCents(text) });
  }
  return items;
}

/** Cash forecast input from the ledger: open invoices and open bills. Recurring bills are not in it yet. */
export function forecastFromBook(book: LedgerBook, options: { asOf: string; openingCash: number; weeks: number; lateDays: number; costSpread: number }): ForecastInput {
  return {
    ...options,
    receivables: openCashItems(book, 'receivable', options.asOf),
    bills: openCashItems(book, 'payable', options.asOf),
    recurring: [],
  };
}
