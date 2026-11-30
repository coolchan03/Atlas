/**
 * A spreadsheet the AI can build and the person can open: cells hold what was typed (a number, text, or a formula starting with "="),
 * and the values are worked out by code with the same formula engine as the formula helper, so the AI never estimates a total.
 * Formulas may refer to other formulas; each is worked out after the cells it reads, and cells that read each other in a circle are
 * marked instead of looping. Pure functions, so every device runs the same arithmetic.
 */
import { evaluateFormula, type Cell, type Grid } from '../formulas/evaluate';

const MAX_ROWS = 500;
const MAX_COLS = 26;
const MAX_CELL_CHARS = 2000;

export interface Sheet { cells: Record<string, string> }
export interface Computed { values: Grid; errors: Record<string, string>; rows: number; cols: number }

const ADDRESS = /^([A-Z])([1-9]\d{0,2})$/;

const columnName = (index: number): string => String.fromCharCode(65 + index);

/** "b7" to { row: 6, col: 1 } (zero-based), or null when it is not a cell of this sheet. */
function parseAddress(text: string): { row: number; col: number } | null {
  const m = ADDRESS.exec(text.trim().toUpperCase());
  if (!m) return null;
  const [col, row] = [m[1].charCodeAt(0) - 65, Number(m[2]) - 1];
  return col < MAX_COLS && row < MAX_ROWS ? { row, col } : null;
}

const addressOf = (row: number, col: number): string => `${columnName(col)}${row + 1}`;

/** What a typed entry means: a formula stays text starting with "=", a number becomes a number, anything else is text. */
function constant(raw: string): Cell {
  const t = raw.trim();
  if (t === '') return null;
  const n = Number(t.replace(/^([-+]?)[$€£]/, '$1').replace(/,(?=\d{3}\b)/g, ''));
  if (/^[-+]?[$€£]?\d[\d,]*(\.\d+)?%?$|^[-+]?\.\d+$/.test(t) && !t.endsWith('%') && Number.isFinite(n)) return n;
  if (/^[-+]?\d+(\.\d+)?%$/.test(t)) return Number(t.slice(0, -1)) / 100;
  if (/^(TRUE|FALSE)$/i.test(t)) return t.toUpperCase() === 'TRUE';
  return raw;
}

/** The size of the sheet's used area. */
function extent(sheet: Sheet): { rows: number; cols: number } {
  let [rows, cols] = [0, 0];
  for (const address of Object.keys(sheet.cells)) {
    const a = parseAddress(address);
    if (a) { rows = Math.max(rows, a.row + 1); cols = Math.max(cols, a.col + 1); }
  }
  return { rows, cols };
}

interface FormulaCell { row: number; col: number; source: string; address: string }

/** The formula cells a formula reads (ranges are expanded; text in quotes is ignored). */
function readsFrom(source: string): string[] {
  const out: string[] = [];
  for (const m of source.replace(/"[^"]*"/g, '').matchAll(/\$?([A-Za-z]{1,3})\$?(\d+)(?::\$?([A-Za-z]{1,3})\$?(\d+))?(?![\w(])/g)) {
    const from = parseAddress(`${m[1]}${m[2]}`);
    const to = m[3] ? parseAddress(`${m[3]}${m[4]}`) : from;
    if (!from || !to) continue;
    for (let r = Math.min(from.row, to.row); r <= Math.max(from.row, to.row); r++) for (let c = Math.min(from.col, to.col); c <= Math.max(from.col, to.col); c++) out.push(addressOf(r, c));
  }
  return out;
}

/** The formulas in an order where each comes after the ones it reads. Cells that read each other in a circle (or read one that does) are left out and marked. */
function settleOrder(formulas: FormulaCell[], errors: Record<string, string>): FormulaCell[] {
  const byAddress = new Map(formulas.map((f) => [f.address, f]));
  const waiting = new Map<string, number>();
  const readers = new Map<string, string[]>();
  for (const f of formulas) {
    const reads = new Set(readsFrom(f.source).filter((a) => byAddress.has(a)));
    waiting.set(f.address, reads.size);
    for (const a of reads) readers.set(a, [...(readers.get(a) ?? []), f.address]);
  }
  const queue = formulas.filter((f) => !waiting.get(f.address));
  const order: FormulaCell[] = [];
  for (let i = 0; i < queue.length; i++) {
    order.push(queue[i]);
    for (const next of readers.get(queue[i].address) ?? []) {
      waiting.set(next, (waiting.get(next) ?? 1) - 1);
      if (!waiting.get(next)) queue.push(byAddress.get(next)!);
    }
  }
  for (const f of formulas) if (waiting.get(f.address)) errors[f.address] = 'This cell refers to itself, directly or through other cells.';
  return order;
}

/** Works out every cell. Never throws. */
export function computeSheet(sheet: Sheet): Computed {
  const { rows, cols } = extent(sheet);
  const values: Grid = Array.from({ length: rows }, () => Array.from({ length: cols }, () => null as Cell));
  const formulas: FormulaCell[] = [];
  for (const [address, raw] of Object.entries(sheet.cells)) {
    const a = parseAddress(address);
    if (!a || raw === '') continue;
    if (raw.trim().startsWith('=')) formulas.push({ ...a, source: raw.trim(), address: address.toUpperCase() });
    else values[a.row][a.col] = constant(raw);
  }
  const errors: Record<string, string> = {};
  for (const f of settleOrder(formulas, errors)) {
    const r = evaluateFormula(f.source, values);
    values[f.row][f.col] = r.ok ? r.value : null;
    if (!r.ok) errors[f.address] = r.error;
  }
  return { values, errors, rows, cols };
}

/** Changes cells (an empty value clears one). Returns the new sheet, or what was wrong with the request. */
export function setCells(sheet: Sheet, changes: Record<string, unknown>): { sheet: Sheet } | { error: string } {
  const cells = { ...sheet.cells };
  for (const [address, value] of Object.entries(changes)) {
    const a = parseAddress(address);
    if (!a) return { error: `"${address}" is not a cell here. Cells run from A1 to ${addressOf(MAX_ROWS - 1, MAX_COLS - 1)}.` };
    const text = value === null || value === undefined ? '' : String(value);
    if (text.length > MAX_CELL_CHARS) return { error: `Cell ${address} is longer than ${MAX_CELL_CHARS} characters.` };
    if (text === '') delete cells[address.toUpperCase()]; else cells[address.toUpperCase()] = text;
  }
  return { sheet: { cells } };
}

/** Splits CSV text into rows of fields (quotes, doubled quotes and newlines inside quotes are understood). */
function splitCsv(text: string): string[][] {
  const rows: string[][] = [];
  let [row, field, quoted] = [[] as string[], '', false];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (c === '"') quoted = false; else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(field); rows.push(row); [row, field] = [[], '']; }
    else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

/** A sheet from CSV text. Fields that start with "=" stay formulas. Too big a table is refused, not cut. */
export function sheetFromCsv(text: string): { sheet: Sheet } | { error: string } {
  const rows = splitCsv(text);
  if (rows.length > MAX_ROWS) return { error: `A sheet holds at most ${MAX_ROWS} rows; this has ${rows.length}.` };
  const wide = rows.reduce((m, r) => Math.max(m, r.length), 0);
  if (wide > MAX_COLS) return { error: `A sheet holds at most ${MAX_COLS} columns; this has ${wide}.` };
  const changes: Record<string, string> = {};
  rows.forEach((r, y) => r.forEach((v, x) => { if (v.trim() !== '') changes[addressOf(y, x)] = v; }));
  return setCells({ cells: {} }, changes);
}

const csvField = (v: Cell): string => {
  const s = v === null ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** The worked-out values as CSV (what a spreadsheet program would export). */
export function sheetToCsv(sheet: Sheet): string {
  const c = computeSheet(sheet);
  return c.values.map((row) => row.map(csvField).join(',')).join('\n');
}
