import {parseCsv} from '../services/rag/convert';
import {dayNumber, toCents} from './cents';

export interface BankLine { id: string; date: string; amount: number; description: string }
export interface CategoryRule { vendor: string; accountId: string }
export interface Categorized { line: BankLine; accountId: string }
export interface Categorization { categorized: Categorized[]; review: BankLine[] }

function line(index: number, raw: {date: string; amount: number; description: string}): BankLine {
  return {id: `bank-${index}`, date: isoDate(raw.date), amount: raw.amount, description: raw.description.trim()};
}

/** MM/DD/YYYY becomes ISO. Anything else must already be ISO, or dayNumber throws. */
function isoDate(text: string): string {
  const t = text.trim();
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  const iso = us ? `${us[3]}-${us[1].padStart(2, '0')}-${us[2].padStart(2, '0')}` : t;
  dayNumber(iso);
  return iso;
}

/** Vendor key used by rules: lowercase letters only, first two words. "ACME HARDWARE #4411" gives "acme hardware". */
export function vendorKey(description: string): string {
  const words = description.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((w) => w.length > 1);
  return words.slice(0, 2).join(' ');
}

export function parseBankCsv(text: string): BankLine[] {
  const [header = [], ...rows] = parseCsv(text);
  const col = (names: string[]) => header.findIndex((h) => names.includes(h.trim().toLowerCase()));
  const dateCol = col(['date', 'posted', 'transaction date']);
  const amountCol = col(['amount']);
  const descCol = col(['description', 'payee', 'memo', 'name']);
  if (dateCol < 0 || amountCol < 0 || descCol < 0) throw new Error('CSV needs date, amount and description columns.');
  return rows.map((r, i) => line(i, {date: r[dateCol], amount: toCents(r[amountCol] ?? ''), description: r[descCol] ?? ''}));
}

export function parseOfx(text: string): BankLine[] {
  return text.split('<STMTTRN>').slice(1).map((block, i) => {
    const body = block.split('</STMTTRN>')[0];
    const tag = (name: string) => new RegExp(`<${name}>([^\\r\\n<]*)`).exec(body)?.[1]?.trim() ?? '';
    const posted = tag('DTPOSTED').slice(0, 8);
    const date = `${posted.slice(0, 4)}-${posted.slice(4, 6)}-${posted.slice(6, 8)}`;
    return line(i, {date, amount: toCents(tag('TRNAMT')), description: tag('NAME') || tag('MEMO')});
  });
}

function qifDate(text: string): string {
  const m = /^(\d{1,2})[/'.](\d{1,2})[/'.](\d{2,4})$/.exec(text);
  if (!m) throw new Error('Unsupported QIF date.');
  const year = m[3].length === 2 ? `20${m[3]}` : m[3];
  return `${year}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
}

export function parseQif(text: string): BankLine[] {
  const out: BankLine[] = [];
  let cur: {date?: string; amount?: string; payee?: string; memo?: string} = {};
  const flush = () => {
    if (cur.date && cur.amount) {
      out.push(line(out.length, {date: cur.date, amount: toCents(cur.amount), description: cur.payee || cur.memo || ''}));
    }
    cur = {};
  };
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.trim();
    if (!l) continue;
    if (l === '^') { flush(); continue; }
    const value = l.slice(1).trim();
    if (l[0] === 'D') cur.date = qifDate(value);
    else if (l[0] === 'T' || l[0] === 'U') cur.amount = value;
    else if (l[0] === 'P') cur.payee = value;
    else if (l[0] === 'M') cur.memo = value;
  }
  flush();
  return out;
}

/** Known vendors are categorized by rule. Everything else waits in the review queue. */
export function categorize(lines: BankLine[], rules: CategoryRule[]): Categorization {
  const byVendor = new Map(rules.map((r) => [r.vendor, r.accountId]));
  const categorized: Categorized[] = [];
  const review: BankLine[] = [];
  for (const l of lines) {
    const accountId = byVendor.get(vendorKey(l.description));
    if (accountId) categorized.push({line: l, accountId});
    else review.push(l);
  }
  return {categorized, review};
}

/** Answering a queued line teaches a rule for its vendor. */
export function answerReview(rules: CategoryRule[], l: BankLine, accountId: string): CategoryRule[] {
  const vendor = vendorKey(l.description);
  if (!vendor) throw new Error('This line has no vendor name to learn from.');
  return [...rules.filter((r) => r.vendor !== vendor), {vendor, accountId}];
}
