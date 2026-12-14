/**
 * Proves a read statement is complete: opening balance plus every transaction must equal the closing balance, to the cent.
 * When it does not, the report says where the gap is as far as the statement lets us tell (a section whose rows do not add
 * up to its printed total, the row where the running balance stops matching, a row whose amount explains the gap), and
 * which pages were read from a picture. Nothing is ever filled in or adjusted to make it tie. Pure.
 */
import type { StatementRead, StatementRow } from './readStatement';

export interface TieOut {
  /** "ties": the balances prove every transaction is in. "off": they do not. "unchecked": no opening or closing balance was found. */
  status: 'ties' | 'off' | 'unchecked';
  netCents: number;
  inCents: number;
  outCents: number;
  /** Closing balance minus (opening balance plus the rows). Zero when it ties. */
  differenceCents?: number;
  /** One sentence on the result. */
  headline: string;
  /** Where the gap is, best lead first. Empty when it ties. */
  where: string[];
  /** Things worth a look even when it ties. */
  notes: string[];
}

export const money = (cents: number): string => {
  const abs = Math.abs(cents);
  return `${cents < 0 ? '-' : ''}${Math.floor(abs / 100).toLocaleString('en-US')}.${String(abs % 100).padStart(2, '0')}`;
};

const rowName = (r: StatementRow): string => `row ${r.n} (${r.date} ${r.description.slice(0, 40)} ${money(r.cents)}, page ${r.page})`;

export function tieOut(read: StatementRead): TieOut {
  const { rows } = read;
  const netCents = rows.reduce((s, r) => s + r.cents, 0);
  const inCents = rows.filter((r) => r.cents > 0).reduce((s, r) => s + r.cents, 0);
  const outCents = rows.filter((r) => r.cents < 0).reduce((s, r) => s - r.cents, 0);
  const where: string[] = [];
  const notes: string[] = [];

  for (const s of read.sectionTotals) {
    if (s.statedCents !== s.rowsCents) {
      const short = s.statedCents - s.rowsCents;
      where.push(`"${s.label}" (page ${s.page}): the rows add to ${money(s.rowsCents)} but the statement's total is ${money(s.statedCents)}, so ${money(Math.abs(short))} is ${short > 0 ? 'missing or misread' : 'extra or misread'} in that section.`);
    }
  }
  if (read.summary.inCents !== undefined && read.summary.inCents !== inCents) {
    where.push(`Money in: the rows add to ${money(inCents)} but the statement's summary says ${money(read.summary.inCents)} (${money(Math.abs(read.summary.inCents - inCents))} apart).`);
  }
  if (read.summary.outCents !== undefined && read.summary.outCents !== outCents) {
    where.push(`Money out: the rows add to ${money(outCents)} but the statement's summary says ${money(read.summary.outCents)} (${money(Math.abs(read.summary.outCents - outCents))} apart).`);
  }
  for (const b of read.balanceBreaks.slice(0, 3)) {
    const r = rows[b.row - 1];
    where.push(`The running balance stops matching at ${rowName(r)}: the rows before it give ${money(b.expectedCents)}, the statement prints ${money(b.printedCents)}. Check that row and the ones just above it.`);
  }
  const unsure = rows.filter((r) => r.signFrom === 'none' || r.signFrom === 'words');
  const pictures = read.pageSources.map((s, i) => (s === 'text' ? 0 : i + 1)).filter(Boolean);
  if (read.unreadable.length) {
    const shown = read.unreadable.slice(0, 3).map((u) => `page ${u.page}: "${u.line.slice(0, 60)}"`).join('; ');
    (read.openingCents !== undefined && read.closingCents !== undefined ? where : notes).push(`${read.unreadable.length} dated line${read.unreadable.length === 1 ? '' : 's'} had no amount that could be read: ${shown}.`);
  }

  if (read.openingCents === undefined || read.closingCents === undefined) {
    const missing = read.openingCents === undefined && read.closingCents === undefined ? 'opening and closing balance' : read.openingCents === undefined ? 'opening balance' : 'closing balance';
    if (pictures.length) notes.push(`Page${pictures.length === 1 ? '' : 's'} ${pictures.join(', ')} ${pictures.length === 1 ? 'was' : 'were'} read from a picture.`);
    return { status: 'unchecked', netCents, inCents, outCents, headline: `Not checked: the ${missing} could not be found, so nothing proves every transaction is in.`, where, notes };
  }

  const differenceCents = read.closingCents - (read.openingCents + netCents);
  if (differenceCents === 0) {
    if (unsure.length) notes.push(`${unsure.length} row${unsure.length === 1 ? '' : 's'} had no printed sign; the balances confirm the signs used.`);
    if (pictures.length) notes.push(`Page${pictures.length === 1 ? '' : 's'} ${pictures.join(', ')} ${pictures.length === 1 ? 'was' : 'were'} read from a picture, and the balances still tie.`);
    return { status: 'ties', netCents, inCents, outCents, differenceCents, headline: `Ties out: ${money(read.openingCents)} plus ${rows.length} transactions is ${money(read.closingCents)}, the closing balance.`, where: [], notes };
  }

  // A single row that would explain the gap: counted twice, or given the wrong sign.
  const flipped = rows.filter((r) => -2 * r.cents === differenceCents);
  const doubled = rows.filter((r) => -r.cents === differenceCents);
  for (const r of flipped.slice(0, 2)) where.push(`The gap is twice the amount of ${rowName(r)}: that row may have the wrong sign (money in read as money out, or the other way).`);
  for (const r of doubled.slice(0, 2)) where.push(`The gap equals ${rowName(r)}: that row may be counted twice, or a line was read as a transaction when it is not one.`);
  if (!flipped.length && !doubled.length) where.push(`A transaction of ${money(Math.abs(differenceCents))} ${differenceCents > 0 ? 'coming in' : 'going out'} may be missing, or a few amounts were misread.`);
  if (unsure.length) where.push(`${unsure.length} row${unsure.length === 1 ? '' : 's'} had no printed sign and no section heading; their sign is a guess: ${unsure.slice(0, 3).map(rowName).join('; ')}.`);
  if (pictures.length) where.push(`Page${pictures.length === 1 ? '' : 's'} ${pictures.join(', ')} ${pictures.length === 1 ? 'was' : 'were'} read from a picture: check ${pictures.length === 1 ? 'it' : 'them'} first, since a misread digit is likely there.`);
  return {
    status: 'off', netCents, inCents, outCents, differenceCents, where, notes,
    headline: `Off by ${money(Math.abs(differenceCents))}: ${money(read.openingCents)} plus the transactions (${money(netCents)}) is ${money(read.openingCents + netCents)}, but the closing balance is ${money(read.closingCents)}.`,
  };
}
