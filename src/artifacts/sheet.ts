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

/** Rows of the whole CSV, unbounded and unpadded. */
function readCsv(text: string): Rows {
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
  return rows;
}

export interface ParsedSheet {
  rows: Rows;
  /** The file's full size when it is bigger than the grid. The grid then opens read only, so no row or column is ever dropped. */
  tooBig?: { rows: number; cols: number };
}

/** RFC 4180 CSV: quoted fields may hold commas, quotes ("") and new lines. Rows are padded to the widest row. */
export function parseSheet(text: string): ParsedSheet {
  const all = readCsv(text);
  let width = 1;
  for (const r of all) if (r.length > width) width = r.length;
  const tooBig = all.length > SHEET_MAX_ROWS || width > SHEET_MAX_COLS ? { rows: all.length, cols: width } : undefined;
  const w = Math.min(width, SHEET_MAX_COLS);
  const out = all.slice(0, SHEET_MAX_ROWS).map((r) => (r.length === w ? r : [...r, ...Array(Math.max(0, w - r.length)).fill('')].slice(0, w)));
  return { rows: out.length ? out : [['']], tooBig };
}

/** The grid's rows (at most SHEET_MAX_ROWS by SHEET_MAX_COLS). Check parseSheet's tooBig before writing them back. */
export const parseCsv = (text: string): Rows => parseSheet(text).rows;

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

/** Sets one cell. Rows that do not change keep their identity, so the grid redraws only the changed row. */
export function setCell(rows: Rows, { row, col }: { row: number; col: number }, value: string): Rows {
  if (rows[row]?.[col] === value) return rows;
  const width = Math.max(rows[0]?.length ?? 0, col + 1);
  const height = Math.max(rows.length, row + 1);
  if (height > SHEET_MAX_ROWS || width > SHEET_MAX_COLS) return rows;
  const pad = (r: string[] = []) => (r.length === width ? r : Array.from({ length: width }, (_cell, c) => r[c] ?? ''));
  const out = width === (rows[0]?.length ?? 0) ? rows.slice() : rows.map((r) => pad(r));
  while (out.length < height) out.push(pad());
  const changed = out[row].slice();
  changed[col] = value;
  out[row] = changed;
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

const CIRCULAR = 'This formula refers back to itself, so it has no settled answer.';
/** Strings, numbers, cell references and ranges, and names, in the order the formula reader sees them. */
const TOKENS = /"(?:[^"]|"")*"|\d+(?:\.\d*)?(?:[eE][+-]?\d+)?|\.\d+|(\$?[A-Za-z]{1,3}\$?\d+(?::\$?[A-Za-z]{1,3}\$?\d+)?)(?![\w(])|[A-Za-z_][\w.]*|[\s\S]/g;

function colIndex(letters: string): number {
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}
function refRange(ref: string): CellRange {
  const [a, b = a] = ref.replace(/\$/g, '').split(':');
  const at = (x: string) => { const m = /^([A-Za-z]+)(\d+)$/.exec(x)!; return { row: Number(m[2]) - 1, col: colIndex(m[1]) }; };
  return rangeOf(at(a), at(b));
}
/** The cells and ranges a formula reads. */
export function formulaRefs(formula: string): CellRange[] {
  const out: CellRange[] = [];
  for (const m of formula.matchAll(TOKENS)) if (m[1]) out.push(refRange(m[1]));
  return out;
}

/**
 * Works out every formula in dependency order, so a long chain (each cell adding to the one above) settles in one pass.
 * Only formulas in an actual loop (one that refers back to itself, directly or through others) are reported as circular.
 */
type FormulaAt = Map<string, { r: number; c: number; f: string }>;

/** For each formula, the formulas it reads. A big range is checked against the formulas, not cell by cell. */
function dependencies(keys: string[], at: FormulaAt): Map<string, string[]> {
  const deps = new Map<string, string[]>();
  for (const k of keys) {
    const list: string[] = [];
    for (const g of formulaRefs(at.get(k)!.f)) {
      const area = (g.bottom - g.top + 1) * (g.right - g.left + 1);
      if (area <= keys.length) {
        for (let r = g.top; r <= g.bottom; r += 1) for (let c = g.left; c <= g.right; c += 1) if (at.has(`${r}:${c}`)) list.push(`${r}:${c}`);
      } else {
        for (const o of keys) { const p = at.get(o)!; if (inRange(g, p.r, p.c)) list.push(o); }
      }
    }
    deps.set(k, list);
  }
  return deps;
}

/** Formulas in the order to work them out (what each reads comes first), and the ones in a loop. Depth-first without
 *  recursion, so a chain thousands of cells long cannot overflow the stack. */
function evaluationOrder(keys: string[], deps: Map<string, string[]>): { order: string[]; circular: Set<string> } {
  const state = new Map<string, 1 | 2>();
  const order: string[] = [];
  const circular = new Set<string>();
  for (const root of keys) {
    if (state.has(root)) continue;
    const stack: Array<[string, number]> = [[root, 0]];
    state.set(root, 1);
    while (stack.length) {
      const top = stack[stack.length - 1];
      const list = deps.get(top[0])!;
      if (top[1] >= list.length) { state.set(top[0], 2); order.push(top[0]); stack.pop(); continue; }
      const next = list[top[1]++];
      const st = state.get(next);
      if (st === 1) {
        // A loop: every formula on the stack from `next` up is part of it.
        for (let i = stack.length - 1; i >= 0; i -= 1) { circular.add(stack[i][0]); if (stack[i][0] === next) break; }
      } else if (!st) { state.set(next, 1); stack.push([next, 0]); }
    }
  }
  return { order, circular };
}

/**
 * Works out every formula in dependency order, so a long chain (each cell adding to the one above) settles in one pass.
 * Only formulas in an actual loop (one that refers back to itself, directly or through others) are reported as circular.
 */
export function computeSheet(rows: Rows): Computed {
  const values: Grid = rows.map((r) => r.map((c) => (c.trim().startsWith('=') ? null : cellValue(c))));
  const errors: Record<string, string> = {};
  const keys: string[] = [];
  const at: FormulaAt = new Map();
  rows.forEach((r, ri) => r.forEach((c, ci) => { const t = c.trim(); if (t.startsWith('=')) { const k = `${ri}:${ci}`; keys.push(k); at.set(k, { r: ri, c: ci, f: t }); } }));
  if (!keys.length) return { values, errors };
  const { order, circular } = evaluationOrder(keys, dependencies(keys, at));
  for (const k of order) {
    const { r, c, f } = at.get(k)!;
    if (circular.has(k)) { errors[k] = CIRCULAR; continue; }
    const res = evaluateFormula(f, values);
    if (res.ok) values[r][c] = res.value; else errors[k] = res.error;
  }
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
  return toCsv(rangeRows(rows, r));
}

/** The selected range as rectangular rows (blank cells filled in when the grid has fewer columns). */
export function rangeRows(rows: Rows, r: CellRange): Rows {
  const width = r.right - r.left + 1;
  return rows.slice(r.top, r.bottom + 1).map((row) => {
    const part = row.slice(r.left, r.right + 1);
    return part.length < width ? [...part, ...Array(width - part.length).fill('')] : part;
  });
}

/** Pastes rectangular rows at one cell, adding rows and columns up to the grid bounds. Unchanged cells keep their values. */
export function pasteTable(rows: Rows, at: { row: number; col: number }, pasted: Rows): Rows {
  const maxRows = SHEET_MAX_ROWS;
  const maxCols = SHEET_MAX_COLS;
  if (!pasted.length || at.row < 0 || at.col < 0 || at.row >= maxRows || at.col >= maxCols) return rows;
  const pastedWidth = Math.max(1, ...pasted.map((r) => r.length));
  const height = Math.min(maxRows, Math.max(rows.length, at.row + pasted.length));
  const width = Math.min(maxCols, Math.max(rows[0]?.length ?? 1, at.col + pastedWidth));
  const out: Rows = [];
  let changed = height !== rows.length || width !== (rows[0]?.length ?? 0);
  for (let i = 0; i < height; i += 1) {
    const base = rows[i] ? rows[i].slice(0, width) : [];
    const next = base.length < width ? [...base, ...Array(width - base.length).fill('')] : base;
    if (base.length < width) changed = true;
    out.push(next);
  }
  for (let pr = 0; pr < pasted.length && at.row + pr < height; pr += 1) {
    for (let pc = 0; pc < pastedWidth && at.col + pc < width; pc += 1) {
      const value = pasted[pr]?.[pc] ?? '';
      if (out[at.row + pr][at.col + pc] !== value) { out[at.row + pr][at.col + pc] = value; changed = true; }
    }
  }
  return changed ? out : rows;
}
