/**
 * A tool that lets the model use a SQLite database on the Windows computer (SQL is Windows only). The person asks in plain English; the model writes the
 * SQL. Read only is the default: the host opens the file read only and refuses anything but one SELECT. When the person has
 * switched on edit mode in the Database screen, one change at a time may run, and each is shown to them, query and all, to say yes
 * to first. With no file named, the database open in the Database screen is used.
 * The query runs on the whole database however large it is; only the rows sent back to the model are a page (40 at a time), and
 * the reply says how many rows there are in all and how to read the next ones.
 */
import type { ToolDefinition } from '../services/tools/types';
import { changeDatabase, loadSchema, previewTable, runQuery, statementKind } from './dbClient';
import { useDbSettings } from './dbSettings';
import { confirm } from '../atlasTools/deviceTools';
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

const READ_ONLY_NOTE = 'Nothing was changed. The database is in read only mode. If the person wants this change, they can switch on edit mode in the Database screen and ask again.';

/** Edit mode: shows the person the exact query and runs it only on their yes. */
async function runChange(file: string, sql: string): Promise<string> {
  if (!useDbSettings.getState().editMode) return READ_ONLY_NOTE;
  const ok = await confirm('Change the database?', `${file}\n\nAtlas wants to run:\n${sql}`, 'Run it');
  if (!ok) return 'The person said no. Nothing was changed.';
  const done = await changeDatabase(file, sql);
  const rows = `${done.changes} ${done.changes === 1 ? 'row' : 'rows'} changed.`;
  if (done.backup) return `Done. ${rows} A backup of the file from before the change is at ${done.backup}.`;
  return `Done. ${rows}`;
}

export async function runDatabaseTool(args: Record<string, unknown>): Promise<string> {
  const named = typeof args.file === 'string' ? args.file.trim() : '';
  const file = named || useDbSettings.getState().current || '';
  if (!file) return 'No database is open. Ask the person to open one in the Database screen, or give the full path to the file.';
  const sql = typeof args.sql === 'string' ? args.sql.trim() : '';
  const table = typeof args.table === 'string' ? args.table.trim() : '';
  const offset = offsetOf(args.offset);
  const page = { offset, limit: REPLY_ROWS + 1 };
  if (sql && statementKind(sql) === 'change') return runChange(file, sql);
  if (sql) return show(await runQuery(file, sql, page), offset);
  if (table) return show(await previewTable(file, table, page), offset);
  const tables = await loadSchema(file);
  if (!tables.length) return 'The database has no tables.';
  return tables.map((t) => `${t.name}: ${t.columns.map((c) => `${c.name} ${c.type}${c.primaryKey ? ' (key)' : ''}`).join(', ')}`).join('\n');
}

export const DATABASE_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'query_database', name: 'query_database', displayName: 'Use a database', windowsOnly: true,
    description: 'Answer questions about a SQLite database of any size on the Windows computer. The person asks in plain English; first call with no sql to see the tables and columns, then write one SQL statement that answers the question and run it. Replies hold 40 rows at a time and say how many there are in all; pass offset for the next 40. For totals and summaries, use COUNT, SUM, AVG and GROUP BY rather than reading every row. Read only by default. Only when the person asked for a change, an INSERT, UPDATE, DELETE, CREATE, ALTER or DROP may be sent: it runs only if they switched on edit mode and say yes to the exact query, one statement at a time. With no file, the database open in the Database screen is used.', icon: 'database',
    parameters: {
      file: { type: 'string', description: 'Full path to the .db, .sqlite or .sqlite3 file. Leave out to use the database open in the Database screen' },
      table: { type: 'string', description: 'A table name to show the first rows of' },
      sql: { type: 'string', description: 'One SQL statement: a SELECT to read, or in edit mode one change the person asked for' },
      offset: { type: 'number', description: 'Skip this many rows, to read the next page. Starts at 0' },
    },
  },
];
