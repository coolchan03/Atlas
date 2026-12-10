import {dayNumber} from './cents';
import type {BankLine} from './bankImport';

export interface LedgerEntry { id: string; date: string; amount: number }
export interface ReconcileResult {
  matched: {bankId: string; ledgerId: string}[];
  unmatchedBank: BankLine[];
  unmatchedLedger: LedgerEntry[];
  /** Unmatched bank total minus unmatched ledger total, in cents. Reported, never posted. */
  difference: number;
}

/** Greedy match on exact amount and a date window. Each ledger entry matches at most one bank line. */
export function reconcileBank(bank: BankLine[], ledger: LedgerEntry[], windowDays = 3): ReconcileResult {
  const free = [...ledger];
  const matched: ReconcileResult['matched'] = [];
  const unmatchedBank: BankLine[] = [];
  for (const line of bank) {
    const day = dayNumber(line.date);
    const i = free.findIndex((e) => e.amount === line.amount && Math.abs(dayNumber(e.date) - day) <= windowDays);
    if (i < 0) unmatchedBank.push(line);
    else {
      matched.push({bankId: line.id, ledgerId: free[i].id});
      free.splice(i, 1);
    }
  }
  const total = (xs: {amount: number}[]) => xs.reduce((sum, x) => sum + x.amount, 0);
  return {matched, unmatchedBank, unmatchedLedger: free, difference: total(unmatchedBank) - total(free)};
}
