/**
 * Talks to the Windows desktop shell's database browser (desktop/lib/dbbrowse.cjs). It is read only: the shell opens the file
 * read only and refuses anything but one SELECT. On Android the phone host opens a private copy of the file the same way. On the web
 * there is no host, so the browser is not offered.
 */
import { Platform } from 'react-native';

export interface DbColumn { name: string; type: string; primaryKey: boolean }
export interface DbTable { name: string; type: string; columns: DbColumn[] }
export interface DbRows { columns: string[]; rows: (string | number | null)[][]; truncated: boolean }
type Reply<T> = ({ ok: true } & T) | { ok: false; error: string };
interface DbHost {
  pick: () => Promise<string | null>;
  schema: (file: string) => Promise<Reply<{ tables: DbTable[] }>>;
  preview: (file: string, table: string) => Promise<Reply<DbRows>>;
  query: (file: string, sql: string) => Promise<Reply<DbRows>>;
}

/** The Windows shell's browser, or on Android the phone one (phoneDbHost.ts), which opens a private copy of the picked file. */
const host = (): DbHost | undefined =>
  (globalThis as { atlasHost?: { db?: DbHost } }).atlasHost?.db
  ?? (Platform.OS === 'android' ? (require('./phoneDbHost') as typeof import('./phoneDbHost')).phoneDbHost as DbHost : undefined);

/** True in the Windows app and on Android. */
export const databaseBrowserAvailable = (): boolean => typeof host()?.pick === 'function';

const need = (): DbHost => {
  const h = host();
  if (!h) throw new Error('The database browser runs in the Windows app and on Android.');
  return h;
};

const unwrap = <T>(reply: Reply<T>): T => {
  if (!reply.ok) throw new Error(reply.error);
  return reply;
};

export const pickDatabase = (): Promise<string | null> => need().pick();
export const loadSchema = async (file: string): Promise<DbTable[]> => unwrap(await need().schema(file)).tables;
export const previewTable = async (file: string, table: string): Promise<DbRows> => unwrap(await need().preview(file, table));
export const runQuery = async (file: string, sql: string): Promise<DbRows> => unwrap(await need().query(file, sql));

const csvCell = (v: string | number | null): string => {
  if (v === null) return '';
  const text = String(v);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** A result as CSV text: a header row, then the rows, with quotes doubled where a cell holds a comma, quote or line break. */
export function rowsToCsv(result: DbRows): string {
  return [result.columns.map(csvCell).join(','), ...result.rows.map((r) => r.map(csvCell).join(','))].join('\r\n');
}
