/**
 * Cleaning and shaping a table step by step, by code: filter, sort, remove repeated rows, fill gaps, drop or rename columns, tidy numbers
 * written as "$1,200", and add a column worked out from the others. Each step returns a new table, so the person can see exactly what was
 * done and go back. The one flexible step (add_column) runs in the sandbox, so the model's formula can never touch anything but the row.
 */
import { runCode } from '../sandbox/run';
import { toNumber } from '../aitools/builtin/tables';
import { describe } from '../aitools/builtin/stats';

export interface Table { header: string[]; rows: string[][] }
export const MAX_ROWS = 5000;
export const MAX_COLUMNS = 60;
type Result = { table: Table; note: string } | { error: string };
type Args = Record<string, any>;

const columnIndex = (t: Table, name: unknown): number => {
  const i = t.header.indexOf(String(name ?? ''));
  if (i < 0) throw new Error(`There is no column "${String(name)}". The columns are: ${t.header.join(', ')}.`);
  return i;
};

const numeric = (t: Table, i: number): number[] => t.rows.map((r) => toNumber(r[i] ?? '')).filter((n): n is number => n !== null);

const TESTS: Record<string, (cell: string, value: string, asNumber: [number | null, number | null]) => boolean> = {
  eq: (c, v, [a, b]) => (a !== null && b !== null ? a === b : c.trim().toLowerCase() === v.trim().toLowerCase()),
  ne: (c, v, [a, b]) => (a !== null && b !== null ? a !== b : c.trim().toLowerCase() !== v.trim().toLowerCase()),
  gt: (_c, _v, [a, b]) => a !== null && b !== null && a > b,
  lt: (_c, _v, [a, b]) => a !== null && b !== null && a < b,
  ge: (_c, _v, [a, b]) => a !== null && b !== null && a >= b,
  le: (_c, _v, [a, b]) => a !== null && b !== null && a <= b,
  contains: (c, v) => c.toLowerCase().includes(v.toLowerCase()),
  empty: (c) => c.trim() === '',
  filled: (c) => c.trim() !== '',
};

function middle(values: number[], how: string): number {
  const d = describe(values);
  if (how === 'mean') return d.mean;
  if (how === 'median') return d.median;
  return d.modes[0] ?? d.median;
}

const STEPS: Record<string, (t: Table, a: Args) => Result> = {
  filter: (t, a) => {
    const test = TESTS[String(a.test)];
    if (!test) throw new Error(`test must be one of: ${Object.keys(TESTS).join(', ')}.`);
    const [i, value] = [columnIndex(t, a.column), String(a.value ?? '')];
    const rows = t.rows.filter((r) => test(r[i] ?? '', value, [toNumber(r[i] ?? ''), toNumber(value)]));
    return { table: { ...t, rows }, note: `kept ${rows.length} of ${t.rows.length} rows where ${a.column} ${a.test} ${value}` };
  },
  sort: (t, a) => {
    const i = columnIndex(t, a.column);
    const sign = a.descending ? -1 : 1;
    const rows = t.rows.slice().sort((x, y) => {
      const [p, q] = [toNumber(x[i] ?? ''), toNumber(y[i] ?? '')];
      return sign * (p !== null && q !== null ? p - q : (x[i] ?? '').localeCompare(y[i] ?? ''));
    });
    return { table: { ...t, rows }, note: `sorted by ${a.column}${a.descending ? ' (largest first)' : ''}` };
  },
  dedupe: (t, a) => {
    const cols = Array.isArray(a.columns) && a.columns.length ? a.columns.map((c: unknown) => columnIndex(t, c)) : t.header.map((_h, i) => i);
    const seen = new Set<string>();
    const rows = t.rows.filter((r) => { const k = JSON.stringify(cols.map((i: number) => r[i] ?? '')); if (seen.has(k)) return false; seen.add(k); return true; });
    return { table: { ...t, rows }, note: `removed ${t.rows.length - rows.length} repeated rows` };
  },
  fill_missing: (t, a) => {
    const i = columnIndex(t, a.column);
    const how = String(a.with ?? 'value');
    const fill = how === 'value' ? String(a.value ?? '') : numeric(t, i).length ? String(Number(middle(numeric(t, i), how).toPrecision(12))) : '';
    if (fill === '') throw new Error(how === 'value' ? 'Give the value to fill with.' : `Column "${a.column}" has no numbers to take the ${how} of.`);
    let count = 0;
    const rows = t.rows.map((r) => { if ((r[i] ?? '').trim() !== '') return r; count++; const next = r.slice(); next[i] = fill; return next; });
    return { table: { ...t, rows }, note: `filled ${count} empty cells in ${a.column} with ${fill}` };
  },
  clean_numbers: (t, a) => {
    const i = columnIndex(t, a.column);
    let count = 0;
    const rows = t.rows.map((r) => { const n = toNumber(r[i] ?? ''); if (n === null || String(n) === r[i]) return r; count++; const next = r.slice(); next[i] = String(n); return next; });
    return { table: { ...t, rows }, note: `rewrote ${count} cells in ${a.column} as plain numbers` };
  },
  drop_columns: (t, a) => {
    const drop = new Set((Array.isArray(a.columns) ? a.columns : [a.column]).map((c: unknown) => columnIndex(t, c)));
    if (drop.size >= t.header.length) throw new Error('That would remove every column.');
    return { table: { header: t.header.filter((_h, i) => !drop.has(i)), rows: t.rows.map((r) => r.filter((_c, i) => !drop.has(i))) }, note: `dropped ${drop.size} column${drop.size === 1 ? '' : 's'}` };
  },
  rename_column: (t, a) => {
    const i = columnIndex(t, a.column);
    const to = String(a.to ?? '').trim();
    if (!to || t.header.includes(to)) throw new Error(to ? `There is already a column "${to}".` : 'Give the new name as "to".');
    return { table: { ...t, header: t.header.map((h, j) => (j === i ? to : h)) }, note: `renamed ${a.column} to ${to}` };
  },
  add_column: (t, a) => {
    const [name, expression] = [String(a.name ?? '').trim(), String(a.expression ?? '').trim()];
    if (!name || t.header.includes(name)) throw new Error(name ? `There is already a column "${name}".` : 'Give the new column a name.');
    if (!expression || expression.length > 500) throw new Error('Give an expression of up to 500 characters, such as row.price * row.quantity (column names with spaces: row["unit price"]).');
    if (t.header.length >= MAX_COLUMNS) throw new Error(`A table holds at most ${MAX_COLUMNS} columns.`);
    const rows = t.rows.map((r) => Object.fromEntries(t.header.map((h, i) => { const n = toNumber(r[i] ?? ''); return [h, n === null ? r[i] ?? '' : n]; })));
    const out = runCode(`return input.rows.map((row, index) => (${expression}));`, { input: { rows } });
    if (!out.ok) throw new Error(`The expression failed: ${out.error}`);
    const values = out.value as unknown[];
    if (!Array.isArray(values) || values.length !== t.rows.length) throw new Error('The expression did not give one value per row.');
    return { table: { header: [...t.header, name], rows: t.rows.map((r, i) => [...r, values[i] === null || values[i] === undefined ? '' : String(typeof values[i] === 'number' ? Number((values[i] as number).toPrecision(12)) : values[i])]) }, note: `added column ${name} = ${expression}` };
  },
};

export const STEP_NAMES = Object.keys(STEPS);

/** Applies one step. Never throws: a mistake comes back as a sentence the model can act on. */
export function applyStep(table: Table, operation: string, args: Args): Result {
  const step = STEPS[operation];
  if (!step) return { error: `Unknown step "${operation}". Choose one of: ${STEP_NAMES.join(', ')}.` };
  try { return step(table, args); } catch (e) { return { error: (e as Error).message }; }
}
