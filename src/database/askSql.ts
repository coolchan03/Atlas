/**
 * "Ask AI" in the Database screen: the person writes a question in plain English and the AI writes one SQL statement for it,
 * from the tables and columns of the open database. The statement is shown to the person before anything changes; a read runs
 * at once, a change waits for edit mode and their yes. Pure parts are exported so they are tested without a model.
 */
import type { DbTable } from './dbClient';

const MAX_SCHEMA_CHARS = 6000;

/** The tables and columns, one line each, cut to fit a small model. */
export function schemaLines(tables: DbTable[]): string {
  const text = tables.map((t) => `${t.name}(${t.columns.map((c) => `${c.name} ${c.type}${c.primaryKey ? ' key' : ''}`.trim()).join(', ')})`).join('\n');
  return text.length > MAX_SCHEMA_CHARS ? `${text.slice(0, MAX_SCHEMA_CHARS)}\n...` : text;
}

export function sqlSystemPrompt(editMode: boolean): string {
  return [
    'You turn a question about a SQLite database into one SQL statement.',
    'Reply with the SQL only, in one ```sql block, and nothing else.',
    'Use only the tables and columns listed. Quote names with double quotes when they have spaces.',
    'For totals and summaries use COUNT, SUM, AVG and GROUP BY. Add LIMIT 500 when listing rows unless the question asks for all.',
    editMode
      ? 'If the person clearly asks to add, change or remove data, write one INSERT, UPDATE, DELETE, CREATE, ALTER or DROP. Otherwise write a SELECT.'
      : 'Write a SELECT only. The database is read only.',
  ].join(' ');
}

export const sqlUserPrompt = (question: string, tables: DbTable[]): string => `Tables:\n${schemaLines(tables)}\n\nQuestion: ${question.trim()}`;

/** The statement in a model's reply: the first ```sql block, else the first line that starts like SQL. Empty when there is none. */
export function extractSql(reply: string): string {
  const block = /```(?:sql|sqlite)?\s*\n?([\s\S]*?)```/i.exec(reply);
  const text = (block ? block[1] : reply).trim();
  const found = /(^|\n|:)\s*((select|insert|update|delete|replace|create|alter|drop|explain)\b|with\s+\w+\s+as\s*\()/i.exec(text);
  if (!found) return '';
  return text.slice(found.index + found[1].length).trim().replace(/;[\s\S]*$/, '').trim();
}

type Ask = (system: string, user: string) => Promise<string>;
const defaultAsk: Ask = (system, user) => (require('../study/engine') as typeof import('../study/engine')).askModel(system, user);

/** The AI's SQL for a question. Throws with a plain reason when no statement came back. */
export async function writeSql(question: string, db: { tables: DbTable[]; editMode: boolean; ask?: Ask }): Promise<string> {
  if (!question.trim()) throw new Error('Write a question first.');
  const ask = db.ask ?? defaultAsk;
  const sql = extractSql(await ask(sqlSystemPrompt(db.editMode), sqlUserPrompt(question, db.tables)));
  if (!sql) throw new Error('The AI did not write a query for that. Try asking another way, or switch to SQL and write it yourself.');
  return sql;
}
