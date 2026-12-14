/**
 * Talks to the Windows desktop shell's database browser (desktop/lib/dbbrowse.cjs). Read only by default: the shell opens the
 * file read only and refuses anything but one SELECT. In edit mode one change at a time may run, after the person says yes to the
 * exact query, and the shell keeps a backup copy first. SQL is Windows only: Android and the web have no host, so it is not offered.
 */

export interface DbColumn { name: string; type: string; primaryKey: boolean }
export interface DbTable { name: string; type: string; columns: DbColumn[] }
/**
 * One page of rows. `truncated` says more rows follow this page; `offset` is where the page starts; `total` is how many rows the
 * table or query has in all (null when it cannot be counted, as for EXPLAIN).
 */
export interface DbRows { columns: string[]; rows: (string | number | null)[][]; truncated: boolean; offset?: number; total?: number | null }
/** Which rows to read: from `offset`, at most `limit` (500 unless asked). */
export interface DbPage { offset?: number; limit?: number }
/** Rows shown on screen at a time. The database itself can be any size. */
export const PAGE_ROWS = 500;
/** Rows read per call when every row is wanted, as for a CSV of the whole result. */
export const EXPORT_PAGE = 5000;
type Reply<T> = ({ ok: true } & T) | { ok: false; error: string };
interface DbHost {
  pick: () => Promise<string | null>;
  schema: (file: string) => Promise<Reply<{ tables: DbTable[] }>>;
  preview: (file: string, table: string, page?: DbPage) => Promise<Reply<DbRows>>;
  query: (file: string, sql: string, page?: DbPage) => Promise<Reply<DbRows>>;
  /** Edit mode: one change, with a backup copy of the file kept first. */
  change?: (file: string, sql: string) => Promise<Reply<DbChange>>;
}
/** What one change did: rows changed, and where the backup copy of the file from before it is. */
export interface DbChange { changes: number; backup: string | null }

/** The Windows shell's browser. */
const host = (): DbHost | undefined => (globalThis as { atlasHost?: { db?: DbHost } }).atlasHost?.db;

/** True in the Windows app. */
export const databaseBrowserAvailable = (): boolean => typeof host()?.pick === 'function';

const need = (): DbHost => {
  const h = host();
  if (!h) throw new Error('The database browser runs in the Windows app.');
  return h;
};

const unwrap = <T>(reply: Reply<T>): T => {
  if (!reply.ok) throw new Error(reply.error);
  return reply;
};

export const pickDatabase = (): Promise<string | null> => need().pick();
export const loadSchema = async (file: string): Promise<DbTable[]> => unwrap(await need().schema(file)).tables;
export const previewTable = async (file: string, table: string, page?: DbPage): Promise<DbRows> => unwrap(await need().preview(file, table, page));
export const runQuery = async (file: string, sql: string, page?: DbPage): Promise<DbRows> => unwrap(await need().query(file, sql, page));

/** Runs one change (INSERT, UPDATE, DELETE, CREATE and the like). Callers ask the person first and show them the query. */
export async function changeDatabase(file: string, sql: string): Promise<DbChange> {
  const h = need();
  if (!h.change) throw new Error('This version of the app cannot change databases yet.');
  return unwrap(await h.change(file, sql));
}

/** Whether a statement only reads, or changes the database. Comments are ignored. */
export function statementKind(sql: string): 'read' | 'change' {
  const text = String(sql ?? '').replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '').trim();
  return /^(insert|update|delete|replace|create|alter|drop|attach|detach|pragma|vacuum)\b/i.test(text) ? 'change' : 'read';
}

/** What a result is read from: a table's rows, or a query. */
export type DbSource = { table: string } | { sql: string };

/** One page of a table or a query. */
export const readPage = (file: string, source: DbSource, page?: DbPage): Promise<DbRows> =>
  ('table' in source ? previewTable(file, source.table, page) : runQuery(file, source.sql, page));

/**
 * Every row of a table or query, read a page at a time, for saving the whole result. Stops at `cap` rows (a million by default)
 * so a runaway query cannot fill the phone's memory; `capped` says it stopped there.
 */
export async function readAllRows(file: string, source: DbSource, cap = 1_000_000): Promise<DbRows & { capped: boolean }> {
  const first = await readPage(file, source, { offset: 0, limit: EXPORT_PAGE });
  const rows = [...first.rows];
  let more = first.truncated;
  while (more && rows.length < cap) {
    const next = await readPage(file, source, { offset: rows.length, limit: EXPORT_PAGE });
    if (!next.rows.length) break;
    rows.push(...next.rows);
    more = next.truncated;
  }
  const capped = more && rows.length >= cap;
  return { columns: first.columns, rows: rows.slice(0, cap), truncated: false, offset: 0, total: first.total ?? rows.length, capped };
}

const csvCell = (v: string | number | null): string => {
  if (v === null) return '';
  const text = String(v);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** A result as CSV text: a header row, then the rows, with quotes doubled where a cell holds a comma, quote or line break. */
export function rowsToCsv(result: DbRows): string {
  return [result.columns.map(csvCell).join(','), ...result.rows.map((r) => r.map(csvCell).join(','))].join('\r\n');
}
