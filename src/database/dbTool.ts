/**
 * A tool that lets the model read a SQLite file on the Windows computer. Read only, like the browser: the desktop shell opens the
 * file read only and refuses anything but one SELECT. Windows only; the person approves each call, which names the file.
 */
import type { ToolDefinition } from '../services/tools/types';
import { loadSchema, previewTable, runQuery } from './dbClient';
import type { DbRows } from './dbClient';

const REPLY_ROWS = 40;

const show = (r: DbRows): string => {
  const lines = [r.columns.join(' | '), ...r.rows.slice(0, REPLY_ROWS).map((row) => row.map((v) => (v === null ? 'NULL' : String(v))).join(' | '))];
  if (r.rows.length === 0) lines.push('(no rows)');
  if (r.rows.length > REPLY_ROWS || r.truncated) lines.push(`[only the first ${REPLY_ROWS} rows are shown here]`);
  return lines.join('\n');
};

export async function runDatabaseTool(args: Record<string, unknown>): Promise<string> {
  const file = typeof args.file === 'string' ? args.file.trim() : '';
  if (!file) throw new Error('Missing required parameter: file');
  const sql = typeof args.sql === 'string' ? args.sql.trim() : '';
  const table = typeof args.table === 'string' ? args.table.trim() : '';
  if (sql) return show(await runQuery(file, sql));
  if (table) return show(await previewTable(file, table));
  const tables = await loadSchema(file);
  if (!tables.length) return 'The database has no tables.';
  return tables.map((t) => `${t.name}: ${t.columns.map((c) => `${c.name} ${c.type}${c.primaryKey ? ' (key)' : ''}`).join(', ')}`).join('\n');
}

export const DATABASE_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'query_database', name: 'query_database', displayName: 'Read a database', windowsOnly: true,
    description: 'Read a SQLite database file on the Windows computer. With only a file, list its tables and columns. With a table, show its first rows. With sql, run one SELECT. It cannot change the database. The user approves each call.', icon: 'database',
    parameters: {
      file: { type: 'string', description: 'Full path to the .db, .sqlite or .sqlite3 file', required: true },
      table: { type: 'string', description: 'A table name to show the first rows of' },
      sql: { type: 'string', description: 'One SELECT statement to run' },
    },
  },
];
