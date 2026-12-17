/**
 * Spreadsheet model for the grid editor: CSV in and out (quoted fields, commas, new lines), direct cell edits, inserting and
 * deleting rows and columns, A1 names, and the values a sheet shows. A cell starting with "=" is a formula worked out by the
 * app's own formula evaluator (no eval, no AI). Pure, so it is tested without the UI.
 */
import { evaluateFormula, type Cell, type Grid } from '../formulas/evaluate';

export type Rows = string[][];

/** Bounds the grid keeps to, so a big file stays responsive on a phone. */
export const SHEET_MAX_ROWS = 2000;
export const SHEET_MAX_COLS = 52;

/** RFC 4180 CSV: quoted fields may hold commas, quotes ("") and new lines. Rows are padded to the widest row. */
export function parseCsv(text: string): Rows {
  const rows: Rows = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const src = text.replace(/\r\n?/g, '\n');
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { field += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else field += ch;
      continue;
    }
    if (ch === '"' && field === '') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const width = Math.max(1, ...rows.map((r) => r.length));
  const out = rows.slice(0, SHEET_MAX_ROWS).map((r) => [...r, ...Array(width - r.length).fill('')].slice(0, SHEET_MAX_COLS));
  return out.length ? out : [['']];
}

const needsQuote = (s: string) => /[",\n\r]/.test(s) || /^\s|\s$/.test(s);
export function toCsv(rows: Rows): string {
  return rows.map((r) => r.map((c) => (needsQuote(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n');
}

/** Column name for a 0-based index: 0 -> A, 25 -> Z, 26 -> AA. */
export function columnName(index: number): string {
  let n = index + 1;
  let s = '';
  while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
  return s;
}
export const cellName = (row: number, col: number): string => `${columnName(col)}${row + 1}`;

export interface CellRange { top: number; left: number; bottom: number; right: number }
export function rangeOf(a: { row: number; col: number }, b: { row: number; col: number } = a): CellRange {
  return { top: Math.min(a.row, b.row), left: Math.min(a.col, b.col), bottom: Math.max(a.row, b.row), right: Math.max(a.col, b.col) };
}
export const rangeName = (r: CellRange): string =>
  r.top === r.bottom && r.left === r.right ? cellName(r.top, r.left) : `${cellName(r.top, r.left)}:${cellName(r.bottom, r.right)}`;
export const inRange = (r: CellRange, row: number, col: number): boolean => row >= r.top && row <= r.bottom && col >= r.left && col <= r.right;

export function setCell(rows: Rows, { row, col }: { row: number; col: number }, value: string): Rows {
  if (rows[row]?.[col] === value) return rows;
  const width = Math.max(rows[0]?.length ?? 0, col + 1);
  const height = Math.max(rows.length, row + 1);
  if (height > SHEET_MAX_ROWS || width > SHEET_MAX_COLS) return rows;
  const out = Array.from({ length: height }, (_row, r) => {
    const src = rows[r] ?? [];
    return Array.from({ length: width }, (_cell, c) => src[c] ?? '');
  });
  out[row][col] = value;
  return out;
}

export function insertRow(rows: Rows, at: number): Rows {
  if (rows.length >= SHEET_MAX_ROWS) return rows;
  const width = rows[0]?.length ?? 1;
  return [...rows.slice(0, at), Array(width).fill(''), ...rows.slice(at)];
}
export function deleteRow(rows: Rows, at: number): Rows {
  const out = rows.filter((_, i) => i !== at);
  return out.length ? out : [Array(rows[0]?.length ?? 1).fill('')];
}
export function insertColumn(rows: Rows, at: number): Rows {
  if ((rows[0]?.length ?? 0) >= SHEET_MAX_COLS) return rows;
  return rows.map((r) => [...r.slice(0, at), '', ...r.slice(at)]);
}
export function deleteColumn(rows: Rows, at: number): Rows {
  if ((rows[0]?.length ?? 0) <= 1) return rows.map(() => ['']);
  return rows.map((r) => r.filter((_, i) => i !== at));
}

/** What a typed cell holds: a number when it reads as one, else text. Formulas are worked out separately. */
export function cellValue(raw: string): Cell {
  const t = raw.trim();
  if (!t) return null;
  if (/^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t)) return Number(t);
  if (/^(true|false)$/i.test(t)) return t.toLowerCase() === 'true';
  return raw;
}

export interface Computed { values: Grid; /** "row:col" -> a plain sentence, for formulas that could not be worked out. */ errors: Record<string, string> }

const PASSES = 12;
/**
 * Works out every formula. Formulas may refer to other formulas: values settle over a few passes. A formula that keeps
 * changing (it refers back to itself) is reported as circular instead of looping.
 */
export function computeSheet(rows: Rows): Computed {
  const values: Grid = rows.map((r) => r.map((c) => (c.trim().startsWith('=') ? null : cellValue(c))));
  const formulas: Array<[number, number, string]> = [];
  rows.forEach((r, ri) => r.forEach((c, ci) => { if (c.trim().startsWith('=')) formulas.push([ri, ci, c.trim()]); }));
  const errors: Record<string, string> = {};
  if (!formulas.length) return { values, errors };
  let changed = new Set<string>();
  for (let pass = 0; pass < PASSES; pass += 1) {
    changed = new Set();
    for (const [r, c, f] of formulas) {
      const res = evaluateFormula(f, values);
      const next = res.ok ? res.value : null;
      if (res.ok) delete errors[`${r}:${c}`]; else errors[`${r}:${c}`] = res.error;
      if (values[r][c] !== next) { values[r][c] = next; changed.add(`${r}:${c}`); }
    }
    if (!changed.size) break;
  }
  for (const key of changed) errors[key] = 'This formula refers back to itself, so it has no settled answer.';
  return { values, errors };
}

/** How a computed value is shown in a cell. */
export function displayValue(v: Cell): string {
  if (v === null) return '';
  if (typeof v === 'number') return String(Number(v.toPrecision(12)));
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  return v;
}

/** The selected range as CSV text with its name, for copying or for an optional AI question (only the selection is sent). */
export function rangeText(rows: Rows, r: CellRange): string {
  const part = rows.slice(r.top, r.bottom + 1).map((row) => row.slice(r.left, r.right + 1));
  return toCsv(part);
}
