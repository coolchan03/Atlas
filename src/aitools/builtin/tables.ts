/**
 * Tables from text: reading CSV, describing each column (type, gaps, repeats, ranges) and grouping. The AI is shown this summary, never every
 * row, so a large file costs a few hundred words of prompt, and every figure in the summary was counted by code.
 */

/** Reads CSV (quoted fields, doubled quotes, line breaks inside quotes; comma, semicolon or tab separated). */
export function parseCsv(text: string): { header: string[]; rows: string[][] } {
  const first = text.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = [',', ';', '\t'].map((d) => ({ d, n: first.split(d).length })).sort((a, b) => b.n - a.n)[0].d;
  const rows: string[][] = [];
  let [row, field, quoted] = [[] as string[], '', false];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (c === '"') quoted = false; else field += c;
    } else if (c === '"') quoted = true;
    else if (c === delimiter) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(field); rows.push(row); [row, field] = [[], '']; }
    else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const clean = rows.filter((r) => r.some((f) => f.trim() !== ''));
  return { header: (clean[0] ?? []).map((h) => h.trim()), rows: clean.slice(1) };
}

const needsQuote = /[",\n\r]/;
export const toCsv = (header: string[], rows: unknown[][]): string => [header, ...rows].map((r) => r.map((f) => { const s = f === null || f === undefined ? '' : String(f); return needsQuote.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\n');

/** Puts a number written with commas into the form JavaScript reads: 1,234.50 and 1.234,50 both mean one thousand two hundred thirty-four and a half; 1,5 is one and a half; 1,234 is a thousand. */
function decimalPoint(s: string): string {
  const [lastComma, lastDot] = [s.lastIndexOf(','), s.lastIndexOf('.')];
  if (lastComma < 0) return s;
  if (lastDot > lastComma) return s.replace(/,/g, '');
  if (lastDot >= 0) return s.replace(/\./g, '').replace(',', '.'); // 1.234,50
  if (/^-?\d{1,3}(,\d{3})+$/.test(s)) return s.replace(/,/g, '');
  return /^-?\d+,\d+$/.test(s) ? s.replace(',', '.') : s.replace(/,/g, '');
}

/** A number as written in a spreadsheet: a currency sign, thousands commas and a trailing percent sign are fine; (500) means minus 500. */
export function toNumber(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  const negative = /^\(.*\)$/.test(t);
  const plain = t.replace(/^\(|\)$/g, '').replace(/[$€£\s]/g, '').replace(/%$/, '');
  const n = Number(decimalPoint(plain));
  return plain && Number.isFinite(n) ? (negative ? -n : n) : null;
}

type ColumnType = 'number' | 'date' | 'boolean' | 'text' | 'empty';
interface ColumnProfile { name: string; type: ColumnType; filled: number; missing: number; distinct: number; min?: number | string; max?: number | string; mean?: number; top?: Array<{ value: string; count: number }> }
export interface TableProfile { rowCount: number; columnCount: number; duplicateRows: number; columns: ColumnProfile[]; sample: string[][] }

const DATE = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2})?/;
const BOOL = new Set(['true', 'false', 'yes', 'no']);

function columnType(values: string[]): ColumnType {
  if (!values.length) return 'empty';
  if (values.every((v) => toNumber(v) !== null)) return 'number';
  if (values.every((v) => DATE.test(v.trim()))) return 'date';
  return values.every((v) => BOOL.has(v.trim().toLowerCase())) ? 'boolean' : 'text';
}

function profileColumn(name: string, raw: string[]): ColumnProfile {
  const values = raw.filter((v) => v.trim() !== '');
  const type = columnType(values);
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  const base: ColumnProfile = { name, type, filled: values.length, missing: raw.length - values.length, distinct: counts.size };
  if (type === 'number') {
    const nums = values.map((v) => toNumber(v)!);
    return { ...base, min: Math.min(...nums), max: Math.max(...nums), mean: nums.reduce((a, b) => a + b, 0) / nums.length };
  }
  if (type === 'date') { const sorted = values.map((v) => v.trim()).sort(); return { ...base, min: sorted[0], max: sorted[sorted.length - 1] }; }
  return { ...base, top: [...counts].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([value, count]) => ({ value: value.slice(0, 60), count })) };
}

/** What a table is made of, found by counting: rows, each column's type and gaps, repeated rows, and the first rows. */
export function profileTable(table: { header: string[]; rows: string[][] }): TableProfile {
  const { header, rows } = table;
  const seen = new Set<string>();
  let duplicateRows = 0;
  for (const r of rows) { const key = JSON.stringify(r); if (seen.has(key)) duplicateRows++; else seen.add(key); }
  return {
    rowCount: rows.length, columnCount: header.length, duplicateRows,
    columns: header.map((name, i) => profileColumn(name, rows.map((r) => r[i] ?? ''))), sample: rows.slice(0, 3).map((r) => r.map((f) => f.slice(0, 40))),
  };
}

export type Aggregate = 'sum' | 'average' | 'count' | 'min' | 'max';

/** One line per distinct value of a column, with the sum, average, count, smallest or largest of another column (blank and non-numeric cells are skipped for the number columns). */
export function groupBy(table: { header: string[]; rows: string[][] }, by: { group: string; value: string; how: Aggregate }): Array<{ group: string; result: number; rows: number }> {
  const [gi, vi] = [table.header.indexOf(by.group), table.header.indexOf(by.value)];
  if (gi < 0) throw new Error(`There is no column called "${by.group}". The columns are: ${table.header.join(', ')}`);
  if (vi < 0) throw new Error(`There is no column called "${by.value}". The columns are: ${table.header.join(', ')}`);
  const groups = new Map<string, number[]>();
  const rowsIn = new Map<string, number>();
  for (const r of table.rows) {
    const g = r[gi] ?? '';
    rowsIn.set(g, (rowsIn.get(g) ?? 0) + 1);
    const n = toNumber(r[vi] ?? '');
    const list = groups.get(g) ?? [];
    if (n !== null) list.push(n);
    groups.set(g, list);
  }
  const apply = (xs: number[], rows: number): number => (by.how === 'count' ? rows : !xs.length ? 0 : by.how === 'sum' ? xs.reduce((a, b) => a + b, 0) : by.how === 'average' ? xs.reduce((a, b) => a + b, 0) / xs.length : by.how === 'min' ? xs.reduce((a, b) => Math.min(a, b)) : xs.reduce((a, b) => Math.max(a, b)));
  return [...groups].map(([group, xs]) => ({ group, result: apply(xs, rowsIn.get(group) ?? 0), rows: rowsIn.get(group) ?? 0 })).sort((a, b) => b.result - a.result);
}
