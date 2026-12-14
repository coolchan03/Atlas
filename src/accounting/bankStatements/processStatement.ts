/**
 * One statement from page text to a checked, categorized result: read the rows, prove them against the balances, put a
 * vendor and category on each, and fingerprint it so the same statement added twice is caught. Pure.
 */
import { classifyRows, type ClassifiedRow, type ClientBookRules } from './classify';
import type { CheckPicture } from './checks';
import { readStatement, yearFromName, type StatementPage, type StatementRead } from './readStatement';
import { tieOut, type TieOut } from './tieOut';

export interface StatementResult {
  fileName: string;
  read: StatementRead;
  check: TieOut;
  rows: ClassifiedRow[];
  pictures: CheckPicture[];
  /** Things to know about how it was read (pages from pictures, check pictures not read, checks whose picture disagreed). */
  notes: string[];
  /** Same account, period, balances and row count: the same statement. */
  fingerprint: string;
}

export function fingerprintOf(read: StatementRead): string {
  const first = read.rows[0]?.date ?? '';
  const last = read.rows[read.rows.length - 1]?.date ?? '';
  return [read.account ?? '', read.period?.start ?? first, read.period?.end ?? last, read.openingCents ?? '', read.closingCents ?? '', read.rows.length, read.rows.reduce((s, r) => s + r.cents, 0)].join('|');
}

export function processStatement(file: { fileName: string; pages: StatementPage[] }, rules: ClientBookRules, extra: { pictures?: CheckPicture[]; notes?: string[]; year?: number } = {}): StatementResult {
  const { fileName, pages } = file;
  const read = readStatement(pages, { year: extra.year ?? yearFromName(fileName) });
  const check = tieOut(read);
  const pictures = extra.pictures ?? [];
  const { rows, notes } = classifyRows(read.rows, rules, pictures);
  return { fileName, read, check, rows, pictures, notes: [...(extra.notes ?? []), ...notes], fingerprint: fingerprintOf(read) };
}

/** Statements whose periods overlap on the same account, which would count the same days twice in the combined file. */
export function overlaps(results: Array<{ fileName: string; account?: string; start?: string; end?: string }>): string[] {
  const out: string[] = [];
  for (let i = 0; i < results.length; i++) for (let j = i + 1; j < results.length; j++) {
    const a = results[i];
    const b = results[j];
    if (!a.start || !a.end || !b.start || !b.end || (a.account ?? '') !== (b.account ?? '')) continue;
    if (a.start <= b.end && b.start <= a.end) out.push(`"${a.fileName}" and "${b.fileName}" cover some of the same days on the same account.`);
  }
  return out;
}
