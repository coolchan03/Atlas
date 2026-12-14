/**
 * Check details. A statement lists a check as "CHECK 1043  250.00" and, on later pages, may show pictures of the paid
 * checks. The printed number and amount come from the statement; the payee, memo and date are written by hand on the
 * check, so what is read from a picture is a guess until the person confirms it. The person can also type a payee for
 * a check with no picture; that is remembered for the client. Pure, apart from the reading itself, which the caller does.
 */
import { extractJson } from '../../workflows/engine';
import { toIsoDate } from '../../workflows/statement';
import { readAmount, type StatementRow } from './readStatement';

export interface CheckPicture {
  number: string;
  page: number;
  payee?: string;
  memo?: string;
  date?: string;
  amountCents?: number;
}
export interface CheckInfo { payee?: string; memo?: string; from: 'picture' | 'you' }

/** The check number of a row such as "Check 1043", "CHECK # 1043" or "1043" under Checks paid; undefined when it is not a check. */
export function checkNumber(row: Pick<StatementRow, 'description' | 'section'>): string | undefined {
  const m = row.description.match(/^\s*(?:check|chk|ck)\s*(?:no\.?|number|#)?\s*(\d{2,7})\b/i);
  if (m) return m[1].replace(/^0+(?=\d)/, '');
  if (row.section && /\bchecks?\b/i.test(row.section)) {
    const n = row.description.match(/^\s*#?\s*(\d{2,7})\s*$/);
    if (n) return n[1].replace(/^0+(?=\d)/, '');
  }
  return undefined;
}

const PAGE_OF_CHECKS = /\b(check\s+images?|images?\s+of\s+(paid\s+)?checks|check\s+copies|copies\s+of\s+checks|substitute\s+checks?)\b|\bpay\s+to\s+the\s+order\s+of\b/i;

/**
 * True when a page holds pictures of checks rather than the list of transactions: it says so, or it has almost no text
 * of its own (and no amounts) while the statement has checks to explain. Such pages are read for check details only.
 */
export function looksLikeCheckPage(text: string, statementHasChecks: boolean): boolean {
  if (PAGE_OF_CHECKS.test(text)) return true;
  return statementHasChecks && text.replace(/\s/g, '').length < 120 && !/\d\.\d{2}\b/.test(text);
}

/** What the picture model is asked for a page of check pictures. */
export const CHECK_PROMPT = 'This page shows pictures of paid bank checks. For each check, read: the check number (printed, top right or along the bottom), the date written on it, the amount, who it is paid to (the line "Pay to the order of"), and the memo line. Handwriting can be hard to read: copy what you can see and do not invent anything. Reply with JSON only: [{"number":"1043","date":"01/05/2026","amount":"250.00","payee":"Mike Lopez","memo":"lawn care"}]. Use "" for anything you cannot read. If there are no checks on the page, reply [].';

const clean = (v: unknown, max: number): string | undefined => {
  const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
  return s && !/^(unknown|n\/?a|none|illegible|\?+)$/i.test(s) ? s : undefined;
};

/** The checks the picture model listed for one page. Entries without a number are dropped, since they cannot be matched. */
export function readCheckReply(reply: string, page: number, year: number): CheckPicture[] {
  const json = extractJson(reply);
  const list = Array.isArray(json) ? json : (json as { checks?: unknown })?.checks;
  if (!Array.isArray(list)) return [];
  const out: CheckPicture[] = [];
  for (const item of list.slice(0, 60) as Array<Record<string, unknown>>) {
    const number = String(item?.number ?? '').replace(/\D/g, '').replace(/^0+(?=\d)/, '');
    if (!number || number.length > 7) continue;
    const amount = clean(item.amount, 20);
    const parsed = amount ? readAmount(amount.replace(/[^\d.,()-]/g, '')) : null;
    const date = clean(item.date, 20);
    out.push({
      number, page,
      payee: clean(item.payee, 80),
      memo: clean(item.memo, 120),
      date: date ? toIsoDate(date, year) ?? undefined : undefined,
      amountCents: parsed ? Math.abs(parsed.cents) : undefined,
    });
  }
  return out;
}

/**
 * Check details for each check row, by row number. The person's own payees come first. A picture is used when its number
 * matches and, when both amounts are known, the amounts match too; a picture whose amount disagrees is left out and noted.
 */
export function matchChecks(
  rows: StatementRow[],
  pictures: CheckPicture[],
  typed: Record<string, { payee: string; memo?: string }>,
): { byRow: Map<number, CheckInfo & { number: string }>; notes: string[] } {
  const byRow = new Map<number, CheckInfo & { number: string }>();
  const notes: string[] = [];
  for (const row of rows) {
    const number = checkNumber(row);
    if (!number) continue;
    const mine = typed[number];
    if (mine?.payee) { byRow.set(row.n, { number, payee: mine.payee, memo: mine.memo, from: 'you' }); continue; }
    const candidates = pictures.filter((p) => p.number === number);
    const fits = candidates.find((p) => p.amountCents === undefined || p.amountCents === Math.abs(row.cents));
    if (fits && (fits.payee || fits.memo)) byRow.set(row.n, { number, payee: fits.payee, memo: fits.memo, from: 'picture' });
    else if (candidates.length && !fits) notes.push(`Check ${number}: the picture on page ${candidates[0].page} shows ${candidates[0].amountCents !== undefined ? (candidates[0].amountCents / 100).toFixed(2) : 'another amount'}, the statement lists ${(Math.abs(row.cents) / 100).toFixed(2)}, so its payee was not used.`);
    else byRow.set(row.n, { number, from: 'picture' });
  }
  return { byRow, notes };
}
