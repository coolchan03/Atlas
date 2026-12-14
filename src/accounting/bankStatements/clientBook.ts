/**
 * A client's bank statements kept together: what each statement said, the client's own vendor and category choices, and
 * the files written from them (one CSV per statement and one combined CSV). Rows are classified again from the stored
 * reading every time, so a correction the person makes reaches every statement, old and new. Pure; the service saves it.
 */
import { classifyRows, combinedRows, emptyRules, rowsToCsv, teach, type ClassifiedRow, type ClientBookRules } from './classify';
import type { CheckPicture } from './checks';
import { overlaps, type StatementResult } from './processStatement';
import type { Direction, StatementRead } from './readStatement';
import { money, tieOut, type TieOut } from './tieOut';

export const BOOK_VERSION = 1;
export const MAX_STATEMENTS = 400;

export interface StoredStatement {
  id: string;
  fileName: string;
  addedAt: number;
  read: StatementRead;
  pictures: CheckPicture[];
  /** How it was read (pages from pictures, check pictures not read). */
  readNotes: string[];
  fingerprint: string;
}

export interface ClientBook { version: number; rules: ClientBookRules; statements: StoredStatement[] }

export const emptyBook = (): ClientBook => ({ version: BOOK_VERSION, rules: emptyRules(), statements: [] });

/** A saved book read back, with anything missing or from a newer shape filled with safe defaults. */
export function loadBook(json: string | null | undefined): ClientBook {
  if (!json) return emptyBook();
  try {
    const raw = JSON.parse(json);
    const base = emptyRules();
    const rules: ClientBookRules = {
      chart: Array.isArray(raw?.rules?.chart) && raw.rules.chart.length ? raw.rules.chart.map(String) : base.chart,
      vendorNames: { ...(raw?.rules?.vendorNames ?? {}) },
      categories: { ...(raw?.rules?.categories ?? {}) },
      checkPayees: { ...(raw?.rules?.checkPayees ?? {}) },
    };
    const statements = Array.isArray(raw?.statements) ? raw.statements.filter((s: any) => s && s.id && s.read && Array.isArray(s.read.rows)) : [];
    return { version: BOOK_VERSION, rules, statements: statements.map((s: any) => ({ ...s, pictures: s.pictures ?? [], readNotes: s.readNotes ?? [] })) };
  } catch {
    return emptyBook();
  }
}

export const saveBook = (book: ClientBook): string => JSON.stringify(book);

export interface StatementView {
  statement: StoredStatement;
  check: TieOut;
  rows: ClassifiedRow[];
  notes: string[];
  csvName: string;
}

/** A file name safe on Android and Windows. */
export const safeName = (name: string): string => name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 80) || 'Statement';

/** The CSV for one statement: named by account and period when the statement says them, otherwise by its file name. */
export function csvNameOf(s: StoredStatement): string {
  const { account, period } = s.read;
  const base = period ? `${account ? `Account ${account} ` : ''}${period.start} to ${period.end}` : s.fileName.replace(/\.[a-z0-9]{2,5}$/i, '');
  return `${safeName(base)}.csv`;
}

/** Every statement classified with the client's current choices, oldest period first. */
export function viewBook(book: ClientBook): StatementView[] {
  const used = new Set<string>();
  return [...book.statements]
    .sort((a, b) => (a.read.period?.start ?? '').localeCompare(b.read.period?.start ?? '') || a.addedAt - b.addedAt)
    .map((statement) => {
      const { rows, notes } = classifyRows(statement.read.rows, book.rules, statement.pictures);
      let csvName = csvNameOf(statement);
      for (let n = 2; used.has(csvName.toLowerCase()); n++) csvName = csvNameOf(statement).replace(/\.csv$/, ` (${n}).csv`);
      used.add(csvName.toLowerCase());
      return { statement, check: tieOut(statement.read), rows, notes: [...statement.readNotes, ...notes], csvName };
    });
}

export interface AddOutcome { book: ClientBook; added?: StoredStatement; sameAs?: string }

/** Adds one processed statement, unless the same statement is already there (same account, period, balances and rows). */
export function addStatement(book: ClientBook, result: StatementResult, stamp: { id: string; at: number }): AddOutcome {
  const { id, at } = stamp;
  const same = book.statements.find((s) => s.fingerprint === result.fingerprint && result.read.rows.length > 0);
  if (same) return { book, sameAs: same.fileName };
  if (book.statements.length >= MAX_STATEMENTS) throw new Error(`A client can have up to ${MAX_STATEMENTS} statements. Remove some before adding more.`);
  const readNotes = result.notes.filter((n) => !/^Check \d+:/.test(n));
  const added: StoredStatement = { id, fileName: result.fileName, addedAt: at, read: result.read, pictures: result.pictures, readNotes, fingerprint: result.fingerprint };
  return { book: { ...book, statements: [...book.statements, added] }, added };
}

export const removeStatement = (book: ClientBook, id: string): ClientBook => ({ ...book, statements: book.statements.filter((s) => s.id !== id) });

/** The person's correction for one vendor, kept for this client's statements from now on and applied to the ones already here. */
export function correct(book: ClientBook, change: { key: string; direction: Direction; vendor?: string; category?: string; check?: { number: string; memo?: string } }): ClientBook {
  return { ...book, rules: teach(book.rules, change) };
}

export const setChart = (book: ClientBook, chart: string[]): ClientBook => ({ ...book, rules: { ...book.rules, chart } });

export interface BookFile { name: string; content: string }

/** The files to write: each statement's CSV, the combined CSV, and a short summary of what tied out. */
export function bookFiles(book: ClientBook, clientName: string): BookFile[] {
  const views = viewBook(book);
  const files: BookFile[] = views.map((v) => ({ name: v.csvName, content: rowsToCsv(v.rows.map((r) => ({ ...r, statement: v.statement.fileName, account: v.statement.read.account }))) }));
  const all = combinedRows(views.flatMap((v, order) => v.rows.map((r) => ({ ...r, statement: v.statement.fileName, account: v.statement.read.account, order }))));
  files.push({ name: `${safeName(clientName)} all statements.csv`, content: rowsToCsv(all) });
  files.push({ name: 'Read me first.txt', content: summaryText(views, clientName) });
  return files;
}

/** One line per statement on whether it tied out, then anything to look at. */
export function summaryText(views: StatementView[], clientName: string): string {
  const lines = [`Bank statements for ${clientName}`, ''];
  const off = views.filter((v) => v.check.status !== 'ties').length;
  lines.push(off ? `${views.length - off} of ${views.length} statements tie out. Check the others before you rely on them.` : `All ${views.length} statements tie out: opening balance plus the rows equals the closing balance.`);
  lines.push('');
  for (const v of views) {
    lines.push(`${v.csvName}: ${v.check.headline}`);
    for (const w of v.check.where) lines.push(`  ${w}`);
    for (const n of v.notes) lines.push(`  ${n}`);
  }
  const clash = overlaps(views.map((v) => ({ fileName: v.statement.fileName, account: v.statement.read.account, start: v.statement.read.period?.start, end: v.statement.read.period?.end })));
  if (clash.length) lines.push('', ...clash);
  const guessed = views.reduce((n, v) => n + v.rows.filter((r) => r.categoryFrom === 'guess').length, 0);
  const total = views.reduce((n, v) => n + v.rows.length, 0);
  lines.push('', `${total} rows. ${guessed} categories are guesses: the Category source column says "Guess (likely)" or "Guess (check it)". The Vendor source column says where each name came from. Names read from a check picture can be handwriting, so check those too.`);
  const inC = views.reduce((n, v) => n + v.rows.filter((r) => r.cents > 0).reduce((s, r) => s + r.cents, 0), 0);
  const outC = views.reduce((n, v) => n + v.rows.filter((r) => r.cents < 0).reduce((s, r) => s + r.cents, 0), 0);
  lines.push(`Money in ${money(inC)}, money out ${money(-outC)}.`);
  return `${lines.join('\n')}\n`;
}
