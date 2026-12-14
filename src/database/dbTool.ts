/**
 * A tool that lets the model read a SQLite file on the Windows computer. Read only, like the browser: the desktop shell opens the
 * file read only and refuses anything but one SELECT. Windows only; the person approves each call, which names the file.
 * The query runs on the whole database however large it is; only the rows sent back to the model are a page (40 at a time), and
 * the reply says how many rows there are in all and how to read the next ones.
 */
import type { ToolDefinition } from '../services/tools/types';
import { loadSchema, previewTable, runQuery } from './dbClient';
import type { DbRows } from './dbClient';

const REPLY_ROWS = 40;

const show = (r: DbRows, offset: number): string => {
  const rows = r.rows.slice(0, REPLY_ROWS);
  const lines = [r.columns.join(' | '), ...rows.map((row) => row.map((v) => (v === null ? 'NULL' : String(v))).join(' | '))];
  if (rows.length === 0) lines.push(offset ? '(no rows from this offset)' : '(no rows)');
  const more = r.rows.length > REPLY_ROWS || r.truncated;
  const total = typeof r.total === 'number' ? ` of ${r.total}` : '';
  if (rows.length && (more || offset)) lines.push(`[rows ${offset + 1} to ${offset + rows.length}${total}]`);
  if (more) lines.push(`[for the next rows, call again with offset ${offset + rows.length}, or use COUNT, SUM, GROUP BY or WHERE so SQLite does the work on the whole database]`);
  return lines.join('\n');
};

const offsetOf = (v: unknown): number => Math.max(0, Math.floor(Number(v) || 0));

export async function runDatabaseTool(args: Record<string, unknown>): Promise<string> {
  const file = typeof args.file === 'string' ? args.file.trim() : '';
  if (!file) throw new Error('Missing required parameter: file');
  const sql = typeof args.sql === 'string' ? args.sql.trim() : '';
  const table = typeof args.table === 'string' ? args.table.trim() : '';
  const offset = offsetOf(args.offset);
  const page = { offset, limit: REPLY_ROWS + 1 };
  if (sql) return show(await runQuery(file, sql, page), offset);
  if (table) return show(await previewTable(file, table, page), offset);
  const tables = await loadSchema(file);
  if (!tables.length) return 'The database has no tables.';
  return tables.map((t) => `${t.name}: ${t.columns.map((c) => `${c.name} ${c.type}${c.primaryKey ? ' (key)' : ''}`).join(', ')}`).join('\n');
}

export const DATABASE_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'query_database', name: 'query_database', displayName: 'Read a database', windowsOnly: true,
    description: 'Read a SQLite database file on the Windows computer, of any size. With only a file, list its tables and columns. With a table, show its rows. With sql, run one SELECT on the whole database. Replies hold 40 rows at a time and say how many there are in all; pass offset for the next 40. For totals and summaries, use COUNT, SUM, AVG and GROUP BY in the SQL rather than reading every row. It cannot change the database. The user approves each call.', icon: 'database',
    parameters: {
      file: { type: 'string', description: 'Full path to the .db, .sqlite or .sqlite3 file', required: true },
      table: { type: 'string', description: 'A table name to show the first rows of' },
      sql: { type: 'string', description: 'One SELECT statement to run' },
      offset: { type: 'number', description: 'Skip this many rows, to read the next page. Starts at 0' },
    },
  },
];
