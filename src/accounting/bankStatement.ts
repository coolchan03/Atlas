/**
 * Turns a bank statement file and a ledger book into the lines the import and reconcile views use.
 * Pure: no file or store access, so the screen passes in the text it read.
 */
import { parseBankCsv, parseOfx, parseQif, type BankLine } from './bankImport';
import type { LedgerBook } from './book';
import { bookDate } from './book';
import type { LedgerEntry } from './bankReconcile';

/** Picks the parser from the file name. Throws for a type the import does not read. */
export function parseStatement(fileName: string, text: string): BankLine[] {
  const ext = fileName.slice(fileName.lastIndexOf('.') + 1).toLowerCase();
  if (ext === 'csv') return parseBankCsv(text);
  if (ext === 'ofx' || ext === 'qfx') return parseOfx(text);
  if (ext === 'qif') return parseQif(text);
  throw new Error('Choose a CSV, OFX, QFX or QIF file.');
}

/** A GnuCash split value such as "-1234/100" as integer cents. */
export function splitCents(value: string): number {
  const [n, d = '1'] = value.trim().split('/');
  const denominator = Number(d);
  if (!Number.isFinite(Number(n)) || !denominator) throw new Error(`Bad split value ${value}.`);
  return Math.round((Number(n) * 100) / denominator);
}

/** The posted amounts on one account, as reconcile entries, in cents. */
export function ledgerEntriesFor(book: LedgerBook, accountId: string): LedgerEntry[] {
  return book.transactions.flatMap((t) =>
    t.splits
      .filter((s) => s.accountId === accountId)
      .map((s) => ({ id: s.id, date: bookDate(t.date), amount: splitCents(s.value) })),
  );
}

/** A cents amount as plain money text, such as "-12.50". */
export function formatCents(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}
