/**
 * The database browser on Android. The person picks a SQLite file; a private copy is opened, so the original is never touched,
 * and the copy is also switched to query only. The same rules as the Windows browser apply: one SELECT (or WITH, EXPLAIN) at a
 * time, rows capped, long cells cut.
 */
import RNFS from 'react-native-fs';

export const MAX_ROWS = 500;
const MAX_CELL = 2000;
const COPY_DIR = `${RNFS.CachesDirectoryPath}/db-browser`;

type Cell = string | number | null;
type Reply<T> = ({ ok: true } & T) | { ok: false; error: string };
interface Db { executeSync: (sql: string, params?: unknown[]) => { rows?: Array<Record<string, unknown>> }; close: () => void }

const quote = (name: string): string => `"${String(name).replace(/"/g, '""')}"`;

/** Why a query is refused, or null when it may run. Same rule as desktop/lib/dbbrowse.cjs. */
export function queryProblem(sql: string): string | null {
  const text = String(sql ?? '').replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '').trim().replace(/;+\s*$/, '');
  if (!text) return 'Write a query first.';
  if (text.includes(';')) return 'Run one query at a time.';
  if (!/^(select|with|explain)\b/i.test(text)) return 'Only SELECT queries run here. This browser does not change the database.';
  return null;
}

export function cell(v: unknown): Cell {
  if (v === null || v === undefined) return null;
  if (typeof v === 'bigint') return v.toString();
  if (v instanceof ArrayBuffer) return `[${v.byteLength} bytes]`;
  if (typeof v === 'string') return v.length > MAX_CELL ? `${v.slice(0, MAX_CELL)}...` : v;
  if (typeof v === 'number') return v;
  return String(v);
}

export function toRows(all: Array<Record<string, unknown>>): { columns: string[]; rows: Cell[][]; truncated: boolean } {
  const columns = all.length ? Object.keys(all[0]) : [];
  return { columns, rows: all.slice(0, MAX_ROWS).map((r) => columns.map((c) => cell(r[c]))), truncated: all.length > MAX_ROWS };
}

function openCopy(file: string): Db {
  const { open } = require('@op-engineering/op-sqlite') as typeof import('@op-engineering/op-sqlite');
  const slash = file.lastIndexOf('/');
  const db = open({ name: file.slice(slash + 1), location: file.slice(0, slash) }) as unknown as Db;
  db.executeSync('PRAGMA query_only = ON');
  return db;
}

const run = <T>(file: string, work: (db: Db) => T): Reply<T> => {
  let db: Db | null = null;
  try {
    db = openCopy(file);
    return { ok: true, ...work(db) } as Reply<T>;
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  } finally {
    db?.close();
  }
};

/** Lets the person pick a file and copies it where Atlas can open it. Null when they cancel. */
async function pick(): Promise<string | null> {
  const picker = require('@react-native-documents/picker') as typeof import('@react-native-documents/picker');
  try {
    const [picked] = await picker.pick({ type: [picker.types.allFiles] });
    await RNFS.mkdir(COPY_DIR);
    const name = (picked.name ?? 'database.db').replace(/[^\w.-]+/g, '_');
    const [copy] = await picker.keepLocalCopy({ files: [{ uri: picked.uri, fileName: `${Date.now()}-${name}` }], destination: 'cachesDirectory' });
    if (copy.status !== 'success') throw new Error(copy.copyError ?? 'The file could not be copied.');
    return decodeURIComponent(copy.localUri.replace(/^file:\/\//, ''));
  } catch (e) {
    if (picker.isErrorWithCode(e) && e.code === picker.errorCodes.OPERATION_CANCELED) return null;
    throw e;
  }
}

export const phoneDbHost = {
  pick,
  schema: async (file: string) => run(file, (db) => {
    const found = db.executeSync("SELECT name, type FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY name").rows ?? [];
    return {
      tables: found.map((t) => ({
        name: String(t.name),
        type: String(t.type),
        columns: (db.executeSync(`PRAGMA table_info(${quote(String(t.name))})`).rows ?? []).map((c) => ({ name: String(c.name), type: String(c.type ?? ''), primaryKey: Number(c.pk) > 0 })),
      })),
    };
  }),
  preview: async (file: string, table: string) => run(file, (db) => {
    const known = db.executeSync("SELECT 1 AS ok FROM sqlite_master WHERE type IN ('table','view') AND name = ?", [table]).rows ?? [];
    if (!known.length) throw new Error('That table is not in this database.');
    return toRows(db.executeSync(`SELECT * FROM ${quote(table)} LIMIT ${MAX_ROWS + 1}`).rows ?? []);
  }),
  query: async (file: string, sql: string) => {
    const problem = queryProblem(sql);
    if (problem) return { ok: false as const, error: problem };
    return run(file, (db) => toRows(db.executeSync(String(sql).trim().replace(/;+\s*$/, '')).rows ?? []));
  },
};
