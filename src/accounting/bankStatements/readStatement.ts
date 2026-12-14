/**
 * Reads the pages of one bank statement into transactions, for the client statements feature. It builds on the plain
 * statement reader in workflows/statement.ts and adds what real bank layouts need:
 * - the year comes from the statement period, and a January statement's December lines get the year before;
 * - amounts printed without a sign take it from the running balance, or else from the section they sit in
 *   ("Deposits and additions", "Checks paid", "Electronic withdrawals"), or else from words such as "purchase";
 * - the daily balance table is skipped, and page headers are not glued onto descriptions;
 * - section totals the statement prints are kept, so a gap can be traced to the section it is in.
 * Pure, no file access. Money is whole cents.
 */
import { AMOUNT, DATE_AT_START, toIsoDate } from '../../workflows/statement';

export type PageSource = 'text' | 'ocr' | 'vision';
export interface StatementPage { text: string; source: PageSource }
export type Direction = 'in' | 'out';
/** Where a row's sign came from, best evidence first. "none" means it was printed without a sign and nothing said which way. */
export type SignSource = 'balance' | 'printed' | 'section' | 'words' | 'none';

export interface StatementRow {
  /** 1-based order on the statement. */
  n: number;
  date: string;
  description: string;
  cents: number;
  /** 1-based page number. */
  page: number;
  signFrom: SignSource;
  /** The section heading the row sat under, when there was one. */
  section?: string;
  balanceCents?: number;
}
export interface SectionTotal { label: string; direction: Direction; statedCents: number; rowsCents: number; page: number }
export interface BalanceBreak { row: number; expectedCents: number; printedCents: number }
export interface StatementRead {
  rows: StatementRow[];
  unreadable: Array<{ page: number; line: string }>;
  openingCents?: number;
  closingCents?: number;
  period?: { start: string; end: string };
  /** The last four digits of the account number, when the statement shows them. */
  account?: string;
  /** Totals the statement prints for each section, next to what the rows under it add up to. */
  sectionTotals: SectionTotal[];
  /** Money in and money out as the statement's summary states them, when it does. */
  summary: { inCents?: number; outCents?: number };
  /** Rows where the printed running balance does not follow from the rows before it. */
  balanceBreaks: BalanceBreak[];
  pageSources: PageSource[];
}

const OPENING = /\b(beginning|opening|previous|starting|prior)\s+balance\b|\bbalance\s+(brought\s+)?forward\b|\bbalance\s+last\s+statement\b/i;
const CLOSING = /\b(ending|closing|new|final)\s+balance\b|\bbalance\s+this\s+statement\b/i;
const IN_HEAD = /\b(deposits?|credits?|additions|money in|incoming)\b/i;
const OUT_HEAD = /\b(withdrawals?|debits?|subtractions|checks|card purchases|purchases|payments|fees|service charges|money out|outgoing|charges)\b/i;
const SKIP_HEAD = /\bdaily\s+(ending\s+|ledger\s+|account\s+)?balances?\b|\bbalance\s+summary\b|\bbalance\s+by\s+date\b/i;
const CHECK_HEAD = /\bchecks?\s+(paid|cleared)\b|^checks\b/i;
const NOISE = /^(page\s+\d+(\s+of\s+\d+)?|\d+\s+of\s+\d+|continued( on next page)?|\(?continued\)?|date\s+(description|transaction|posted)|account\s+(number|no\.?|#)|statement\s+(period|date)|member\s+fdic|customer\s+service)/i;
const IN_WORDS = /\b(deposit|direct\s+dep|payroll|refund|interest\s+(paid|earned|credit)|transfer\s+from|zelle\s+(payment\s+)?from|received|reversal|payout|credit\b)/i;
const OUT_WORDS = /\b(purchase|pos\b|debit|withdrawal|atm\b|check\b|chk\b|payment\s+to|transfer\s+to|zelle\s+(payment\s+)?to|fee\b|bill\s?pay|autopay|ach\s+pmt)/i;

const amountPattern = (): RegExp => new RegExp(AMOUNT.source, 'gi');

interface Amount { cents: number; signed: boolean }

/** One printed amount: its size in cents, and whether it carried a sign ("-", brackets, CR, DR). */
export function readAmount(text: string): Amount | null {
  const m = text.trim().match(/^(\(?)(-?)\$?\s?(\d+(?:,\d{3})*(?:\.\d{2})?)\)?(?:\s?(CR|DR))?$/i);
  if (!m) return null;
  const [whole, fraction = '00'] = m[3].replace(/,/g, '').split('.');
  const value = Number(whole + fraction);
  if (!Number.isSafeInteger(value)) return null;
  const mark = (m[4] || '').toUpperCase();
  const negative = m[1] === '(' || m[2] === '-' || mark === 'DR';
  return { cents: negative ? -value : value, signed: negative || mark === 'CR' };
}

const amountsIn = (text: string): Array<{ amount: Amount; index: number }> =>
  [...text.matchAll(amountPattern())].flatMap((m) => { const a = readAmount(m[0]); return a ? [{ amount: a, index: m.index ?? 0 }] : []; });

/** A date written at the start of a line, with whether the text carried its own year. */
function leadingDate(line: string, year: number): { iso: string; rest: string; hasYear: boolean } | null {
  const d = line.match(DATE_AT_START);
  if (!d) return null;
  const iso = toIsoDate(d[1], year);
  if (!iso) return null;
  const t = d[1].trim();
  const hasYear = /\d{4}/.test(t) || /^\d{1,2}[/-]\d{1,2}[/-]\d{2}$/.test(t) || /^\d{1,2}\s+[A-Za-z]+\.?\s+\d{2}$/.test(t) || /^[A-Za-z]+\.?\s+\d{1,2},?\s+\d{2}$/.test(t);
  return { iso, rest: line.slice(d[0].length), hasYear };
}

const PERIOD_PATTERNS: RegExp[] = [
  /(\d{4}-\d{2}-\d{2})\s*(?:-|–|to|through|thru)\s*(\d{4}-\d{2}-\d{2})/i,
  /(\d{1,2}\/\d{1,2}\/\d{2,4})\s*(?:-|–|to|through|thru)\s*(\d{1,2}\/\d{1,2}\/\d{2,4})/i,
  /([A-Za-z]{3,9}\.?\s+\d{1,2},?\s+\d{4})\s*(?:-|–|to|through|thru)\s*([A-Za-z]{3,9}\.?\s+\d{1,2},?\s+\d{4})/i,
];
const SHORT_PERIOD = /([A-Za-z]{3,9})\.?\s+(\d{1,2})\s*(?:-|–|to|through|thru)\s*([A-Za-z]{3,9}\.?\s+\d{1,2},?\s+(\d{4}))/i;

/** The statement period, when the text states one with a year. */
export function findPeriod(text: string): { start: string; end: string } | undefined {
  for (const pattern of PERIOD_PATTERNS) {
    const m = text.match(pattern);
    if (!m) continue;
    const start = toIsoDate(m[1].replace(/,/g, ''), 2000);
    const end = toIsoDate(m[2].replace(/,/g, ''), 2000);
    if (start && end && start <= end) return { start, end };
  }
  const m = text.match(SHORT_PERIOD);
  if (m) {
    const end = toIsoDate(m[3].replace(/,/g, ''), Number(m[4]));
    let start = toIsoDate(`${m[1]} ${m[2]} ${m[4]}`, Number(m[4]));
    if (start && end && start > end) start = toIsoDate(`${m[1]} ${m[2]} ${Number(m[4]) - 1}`, Number(m[4]) - 1);
    if (start && end) return { start, end };
  }
  return undefined;
}

/** The last four digits of the account number, when a line such as "Account number: XXXX1234" shows it. */
export function findAccount(text: string): string | undefined {
  const m = text.match(/account\s*(?:number|no\.?|#)?\s*:?\s*[x*•\d\s-]*?(\d{4})\b/i);
  return m?.[1];
}

/** A year from the file name, such as "2026-01 checking.pdf". */
export const yearFromName = (name: string): number | undefined => { const m = name.match(/(?:^|\D)(20\d{2})(?:\D|$)/); return m ? Number(m[1]) : undefined; };

interface Section { label: string; direction?: Direction; skip: boolean; checks: boolean; page: number; rows: number[]; totalCents?: number }

/** A heading line: words with no date and no amount that name a kind of section. */
function sectionFrom(line: string, page: number): Section | null {
  if (line.length > 70 || amountsIn(line).length || /^\s*total\b/i.test(line)) return null;
  if (SKIP_HEAD.test(line)) return { label: line.trim(), skip: true, checks: false, page, rows: [] };
  const inside = IN_HEAD.test(line);
  const outside = OUT_HEAD.test(line);
  if (!inside && !outside && !/\b(transaction|activity|history)\b/i.test(line)) return null;
  const direction: Direction | undefined = inside && !outside ? 'in' : outside && !inside ? 'out' : undefined;
  return { label: line.trim(), direction, skip: false, checks: CHECK_HEAD.test(line), page, rows: [] };
}

const wordsDirection = (description: string): Direction | undefined => {
  const i = IN_WORDS.test(description);
  const o = OUT_WORDS.test(description);
  return i && !o ? 'in' : o && !i ? 'out' : undefined;
};

interface Raw { date: string; description: string; amounts: Amount[]; page: number; section?: Section; continuations: number }

/** A check line such as "1001  01/08  150.00" or "1001 * 01/08 150.00" in the checks section. */
function checkLine(line: string, year: number): { date: string; hasYear: boolean; description: string; rest: string } | null {
  const m = line.match(/^\s*(\d{3,7})\s*[*^#]?\s+(.*)$/);
  if (!m) return null;
  const d = leadingDate(m[2], year);
  return d ? { date: d.iso, hasYear: d.hasYear, description: `Check ${m[1]}`, rest: d.rest } : null;
}

interface Pending { line: string; page: number; date: string; description: string }

/** What has been read so far, line by line. */
interface Reading {
  year: number;
  placeDate: (iso: string, hasYear: boolean) => string;
  openingCents?: number;
  closingCents?: number;
  raws: Raw[];
  unreadable: Array<{ page: number; line: string }>;
  sections: Section[];
  summary: { inCents?: number; outCents?: number };
  section?: Section;
  pending: Pending | null;
  /** The last row, which a following line without an amount may continue. */
  last: Raw | null;
  /** The page being read, from 1. */
  page: number;
}

/** A dated line whose amount never came: kept as unreadable so the tie-out can point at it. */
function flush(st: Reading): void {
  if (st.pending) { st.unreadable.push({ page: st.pending.page, line: st.pending.line }); st.pending = null; }
}

function push(st: Reading, r: Omit<Raw, 'continuations' | 'section'>): void {
  const raw: Raw = { ...r, section: st.section, continuations: 0 };
  st.raws.push(raw);
  st.section?.rows.push(st.raws.length - 1);
  st.last = raw;
}

const namedDirection = (line: string): Direction | undefined => {
  const inside = IN_HEAD.test(line);
  const outside = OUT_HEAD.test(line);
  if (inside === outside) return undefined;
  return inside ? 'in' : 'out';
};

/** Opening and closing balance lines, and section headings. True when the line was one. */
function readFrame(st: Reading, line: string, lastAmount: number | null): boolean {
  if (lastAmount !== null && !st.section?.skip) {
    if (OPENING.test(line)) { flush(st); st.openingCents ??= lastAmount; st.last = null; return true; }
    if (CLOSING.test(line)) { flush(st); st.closingCents = lastAmount; st.last = null; return true; }
  }
  const heading = sectionFrom(line, st.page);
  if (!heading) return false;
  flush(st);
  st.section = heading;
  st.sections.push(heading);
  st.last = null;
  return true;
}

/** A total line, or a line of the summary box before the first transaction. True when the line was one. */
function readTotal(st: Reading, line: string, lastAmount: number): boolean {
  const named = namedDirection(line);
  const { section } = st;
  if (/\btotal\b/i.test(line)) {
    flush(st);
    if (section && !section.skip && section.direction && section.totalCents === undefined && (!named || named === section.direction)) section.totalCents = Math.abs(lastAmount);
    else if (named && !section) st.summary[named === 'in' ? 'inCents' : 'outCents'] = Math.abs(lastAmount);
    st.last = null;
    return true;
  }
  // The summary box before the first transaction: "Deposits and additions  3  $2,500.00".
  if (named && !st.raws.length && !section && !/balance/i.test(line)) {
    const key = named === 'in' ? 'inCents' : 'outCents';
    st.summary[key] = (st.summary[key] ?? 0) + Math.abs(lastAmount);
    return true;
  }
  return false;
}

/** A transaction line: a dated line, or a check line in the checks section. Its amount may come on a later line. */
function readRow(st: Reading, start: { date: string; rest: string; check?: string }, line: string): void {
  flush(st);
  const { page } = st;
  const found = amountsIn(start.rest);
  const prefix = start.check ? `${start.check} ` : '';
  if (!found.length) {
    st.pending = { line, page, date: start.date, description: `${prefix}${start.rest}`.replace(/\s+/g, ' ').trim() };
    return;
  }
  let description = `${prefix}${start.rest.slice(0, found[0].index)}`.replace(/\s+/g, ' ').trim();
  if (st.section?.checks && /^\d{3,7}$/.test(description)) description = `Check ${description}`;
  push(st, { date: start.date, description: description || (start.check ?? ''), amounts: found.map((f) => f.amount), page });
}

/** A line after a dated line that had no amount: it either brings the amount or adds to the description. */
function readPending(st: Reading, pending: Pending, line: string): void {
  const found = amountsIn(line);
  if (!found.length) { pending.description += ` ${line}`; return; }
  st.pending = null;
  push(st, { date: pending.date, description: `${pending.description} ${line.slice(0, found[0].index)}`.replace(/\s+/g, ' ').trim(), amounts: found.map((f) => f.amount), page: st.page });
}

function readLine(st: Reading, line: string): void {
  const amounts = amountsIn(line);
  const lastAmount = amounts.length ? amounts[amounts.length - 1].amount.cents : null;
  if (readFrame(st, line, lastAmount)) return;
  const dated = leadingDate(line, st.year);
  const check = !dated && st.section?.checks ? checkLine(line, st.year) : null;
  if (!dated && !check) {
    if (lastAmount !== null && readTotal(st, line, lastAmount)) return;
  } else {
    if (st.section?.skip) return;
    const start = dated
      ? { date: st.placeDate(dated.iso, dated.hasYear), rest: dated.rest }
      : { date: st.placeDate(check!.date, check!.hasYear), rest: check!.rest, check: check!.description };
    readRow(st, start, line);
    return;
  }
  if (st.pending) { readPending(st, st.pending, line); return; }
  const tail = st.last;
  if (tail && !amounts.length && !NOISE.test(line) && tail.continuations < 2) {
    tail.description = `${tail.description} ${line}`.replace(/\s+/g, ' ').trim();
    tail.continuations += 1;
  }
}

/**
 * Reads the pages into rows. `year` is used when the statement period gives none (the file name's year, or this year).
 * The order of rows is the order on the statement.
 */
export function readStatement(pages: StatementPage[], options: { year?: number } = {}): StatementRead {
  const all = pages.map((p) => p.text).join('\n');
  const period = findPeriod(all);
  const st: Reading = {
    year: period ? Number(period.end.slice(0, 4)) : (options.year ?? new Date().getFullYear()),
    placeDate: (iso, hasYear) => (hasYear || !period || iso <= period.end ? iso : `${Number(iso.slice(0, 4)) - 1}${iso.slice(4)}`),
    raws: [], unreadable: [], sections: [], summary: {}, pending: null, last: null, page: 1,
  };
  pages.forEach((p, index) => {
    st.last = null; // a new page never continues the last description of the page before
    st.page = index + 1;
    for (const rawLine of p.text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (line) readLine(st, line);
    }
  });
  flush(st);
  const { rows, balanceBreaks } = signRows(st.raws, st.openingCents);
  const sectionTotals: SectionTotal[] = st.sections.filter((s) => s.direction && s.totalCents !== undefined && s.rows.length).map((s) => ({
    label: s.label, direction: s.direction!, statedCents: s.totalCents!, page: s.page,
    rowsCents: s.rows.reduce((sum, i) => sum + Math.abs(rows[i].cents), 0),
  }));
  return { rows, unreadable: st.unreadable, openingCents: st.openingCents, closingCents: st.closingCents, period, account: findAccount(all), sectionTotals, summary: st.summary, balanceBreaks, pageSources: pages.map((p) => p.source) };
}

/** True when most rows print two amounts and the last one is a balance. Checked on the sizes only, so unsigned amounts count. */
function usesRunningBalance(raws: Raw[], opening: number | undefined): boolean {
  const two = raws.filter((r) => r.amounts.length >= 2);
  if (two.length < 2 || two.length < raws.length * 0.7) return false;
  let hits = 0;
  let previous = opening;
  for (const r of two) {
    const a = Math.abs(r.amounts[0].cents);
    const b = r.amounts[r.amounts.length - 1].cents;
    if (previous !== undefined && (previous + a === b || previous - a === b)) hits++;
    previous = b;
  }
  const checkable = opening !== undefined ? two.length : two.length - 1;
  return hits >= Math.max(1, Math.round(checkable * 0.6));
}

/** The sign a row would get without a balance to check it against. */
function provisional(r: Raw, amount: Amount): { cents: number; from: SignSource } {
  if (amount.signed) return { cents: amount.cents, from: 'printed' };
  const size = Math.abs(amount.cents);
  if (r.section?.direction) return { cents: r.section.direction === 'out' ? -size : size, from: 'section' };
  const words = wordsDirection(r.description);
  if (words) return { cents: words === 'out' ? -size : size, from: 'words' };
  return { cents: size, from: 'none' };
}

function signRows(raws: Raw[], opening: number | undefined): { rows: StatementRow[]; balanceBreaks: BalanceBreak[] } {
  const running = usesRunningBalance(raws, opening);
  const balanceBreaks: BalanceBreak[] = [];
  let previous = opening;
  let pendingSum = 0;
  const rows = raws.map((r, i): StatementRow => {
    const base = { n: i + 1, date: r.date, description: r.description, page: r.page, ...(r.section ? { section: r.section.label } : {}) };
    if (!running) {
      // Without a running balance, a second amount on the line is not a balance, so the last amount is the transaction.
      const p = provisional(r, r.amounts[r.amounts.length - 1]);
      return { ...base, cents: p.cents, signFrom: p.from };
    }
    const guess = provisional(r, r.amounts[0]);
    if (r.amounts.length < 2) { pendingSum += guess.cents; return { ...base, cents: guess.cents, signFrom: guess.from }; }
    const size = Math.abs(r.amounts[0].cents);
    const balance = r.amounts[r.amounts.length - 1].cents;
    let row: StatementRow;
    if (previous === undefined) row = { ...base, cents: guess.cents, signFrom: guess.from, balanceCents: balance };
    else if (previous + pendingSum + size === balance) row = { ...base, cents: size, signFrom: 'balance', balanceCents: balance };
    else if (previous + pendingSum - size === balance) row = { ...base, cents: -size, signFrom: 'balance', balanceCents: balance };
    else {
      row = { ...base, cents: guess.cents, signFrom: guess.from, balanceCents: balance };
      balanceBreaks.push({ row: i + 1, expectedCents: previous + pendingSum + guess.cents, printedCents: balance });
    }
    previous = balance;
    pendingSum = 0;
    return row;
  });
  return { rows, balanceBreaks };
}
