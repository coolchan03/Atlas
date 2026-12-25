/**
 * Reading pasted CSV or tab-separated tables and numeric cells for regression. No native code.
 *
 * Numeric grammar: an optional sign, plain digits (or comma thousands groups such as 1,234), an optional decimal
 * part, and optional scientific notation (2.5e3). JavaScript-only forms such as 0x10, 0b101, 0o7, Infinity and
 * currency text such as $12 are rejected instead of being silently converted. CSV follows RFC 4180 quoting:
 * doubled quotes escape a quote, commas/tabs and newlines inside quotes stay in the cell, a closing quote must be
 * followed only by whitespace, a delimiter or a line break, and a UTF-8 BOM is ignored. Tables are bounded.
 */
import type { DataTable } from './types';

export const MAX_DATA_CHARS = 2_000_000;
export const MAX_DATA_ROWS = 50_000;
export const MAX_DATA_COLUMNS = 500;

const MISSING = new Set(['', 'na', 'n/a', 'nan', 'null', 'none', '-', '.']);
const NUMBER_PATTERN = /^[+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

/** True when text is a missing-data marker (blank, NA, null and similar). */
export function isMissingCell(raw: string | null | undefined): boolean {
  return raw === null || raw === undefined || MISSING.has(String(raw).trim().toLowerCase());
}

/** Reads a numeric cell. Returns null for a missing cell and NaN for text outside the documented numeric grammar. */
export function parseNumberCell(raw: string | null | undefined): number | null {
  if (isMissingCell(raw)) return null;
  let text = String(raw).trim();
  if (!NUMBER_PATTERN.test(text)) return NaN;
  if (text.includes(',')) text = text.replace(/,/g, '');
  const value = Number(text);
  return Number.isFinite(value) ? value : NaN;
}

function delimiterOf(text: string): string {
  const line = text.split(/\r?\n/).find((part) => part.trim().length > 0) ?? '';
  let tabs = 0;
  let commas = 0;
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch === '\t') tabs += 1;
    else if (!quoted && ch === ',') commas += 1;
  }
  return tabs > commas ? '\t' : ',';
}

interface SplitRow { cells: string[]; line: number }
interface RowScan {
  rows: SplitRow[]; row: string[]; cell: string; quoted: boolean; afterQuote: boolean;
  line: number; rowLine: number; rowQuoted: boolean; delimiter: string;
}
interface ScanStep { next: number; error: string | null }

const lineError = (line: number, dataRows: number, message: string): string => (
  `Line ${line} (data row ${Math.max(0, dataRows)}): ${message}`
);

function finishScanRow(st: RowScan): void {
  st.row.push(st.cell);
  st.cell = '';
  st.afterQuote = false;
  const hasValue = st.rowQuoted || st.row.some((value) => value.trim().length > 0);
  if (hasValue) st.rows.push({ cells: st.row.map((value) => value.trim()), line: st.rowLine });
  st.row = [];
  st.rowQuoted = false;
}

function scanQuoted(st: RowScan, text: string, i: number): ScanStep {
  const ch = text[i];
  if (ch === '"' && text[i + 1] === '"') { st.cell += '"'; return { next: i + 1, error: null }; }
  if (ch === '"') { st.quoted = false; st.afterQuote = true; return { next: i, error: null }; }
  if (ch === '\r' || ch === '\n') {
    st.cell += '\n';
    st.line += 1;
    return { next: ch === '\r' && text[i + 1] === '\n' ? i + 1 : i, error: null };
  }
  st.cell += ch;
  return { next: i, error: null };
}

function scanAfterQuote(st: RowScan, text: string, i: number): ScanStep {
  const ch = text[i];
  if (ch === st.delimiter) { st.row.push(st.cell); st.cell = ''; st.afterQuote = false; return { next: i, error: null }; }
  if (ch === '\n' || ch === '\r') {
    const skip = ch === '\r' && text[i + 1] === '\n' ? 1 : 0;
    finishScanRow(st);
    st.line += 1;
    st.rowLine = st.line;
    return { next: i + skip, error: null };
  }
  if (ch === ' ' || ch === '\t') return { next: i, error: null }; // spaces after a closing quote are ignored
  return { next: i, error: lineError(st.line, st.rows.length, 'text follows a closing quote. Put the whole value in quotes and double any quote inside it.') };
}

function scanPlain(st: RowScan, text: string, i: number): ScanStep {
  const ch = text[i];
  if (ch === '"' && st.cell.trim() === '') { st.quoted = true; st.cell = ''; st.rowQuoted = true; return { next: i, error: null }; }
  if (ch === '"') return { next: i, error: lineError(st.line, st.rows.length, 'a quote appears inside an unquoted value. Wrap the whole value in double quotes or remove the quote.') };
  if (ch === st.delimiter) { st.row.push(st.cell); st.cell = ''; return { next: i, error: null }; }
  if (ch === '\n' || ch === '\r') {
    const skip = ch === '\r' && text[i + 1] === '\n' ? 1 : 0;
    finishScanRow(st);
    st.line += 1;
    st.rowLine = st.line;
    return { next: i + skip, error: null };
  }
  st.cell += ch;
  return { next: i, error: null };
}

function splitRows(text: string, delimiter: string): { rows: SplitRow[]; error: string | null } {
  const st: RowScan = { rows: [], row: [], cell: '', quoted: false, afterQuote: false, line: 1, rowLine: 1, rowQuoted: false, delimiter };
  let i = 0;
  while (i < text.length) {
    const step = st.quoted ? scanQuoted(st, text, i) : st.afterQuote ? scanAfterQuote(st, text, i) : scanPlain(st, text, i);
    if (step.error) return { rows: [], error: step.error };
    i = step.next + 1;
  }
  if (st.quoted) return { rows: [], error: lineError(st.rowLine, st.rows.length, 'a quoted value is not closed. Check the double quotes.') };
  if (st.cell.length > 0 || st.row.length > 0 || st.afterQuote) finishScanRow(st);
  return { rows: st.rows, error: null };
}

/**
 * Parses pasted CSV or TSV text. The first row holds column names; later rows are data.
 * Blank lines are skipped and short rows are padded with empty cells (missing values).
 */
export function parseDataText(input: string): { table: DataTable | null; error: string | null } {
  if (typeof input !== 'string') return { table: null, error: 'Paste a table with a header row and at least one data row.' };
  const text = input.replace(/^\uFEFF/, '');
  if (!text.trim()) return { table: null, error: 'Paste a table with a header row and at least one data row.' };
  if (text.length > MAX_DATA_CHARS) {
    return { table: null, error: `The pasted table is too large (${text.length} characters). Use at most ${MAX_DATA_CHARS.toLocaleString('en-US')} characters.` };
  }
  const delimiter = delimiterOf(text);
  const split = splitRows(text, delimiter);
  if (split.error) return { table: null, error: split.error };
  const nonempty = split.rows;
  if (nonempty.length < 2) return { table: null, error: 'Add a header row and at least one data row.' };
  if (nonempty.length - 1 > MAX_DATA_ROWS) {
    return { table: null, error: `The table has too many data rows (${nonempty.length - 1}). Use at most ${MAX_DATA_ROWS.toLocaleString('en-US')} rows.` };
  }
  const columns = nonempty[0].cells.map((name) => name.trim());
  if (columns.length > MAX_DATA_COLUMNS) return { table: null, error: `The table has too many columns (${columns.length}). Use at most ${MAX_DATA_COLUMNS}.` };
  if (columns.some((name) => !name)) return { table: null, error: 'Every column needs a name in the first row.' };
  if (new Set(columns).size !== columns.length) {
    const repeated = columns.find((name, i) => columns.indexOf(name) !== i);
    return { table: null, error: `The column name "${repeated}" appears more than once. Make each name unique.` };
  }
  const rows: string[][] = [];
  for (let i = 1; i < nonempty.length; i += 1) {
    const row = nonempty[i].cells;
    if (row.length > columns.length) {
      return { table: null, error: `Data row ${i} (line ${nonempty[i].line}) has ${row.length} values but the header has ${columns.length} columns.` };
    }
    rows.push(Array.from({ length: columns.length }, (_, j) => row[j] ?? ''));
  }
  return { table: { columns, rows }, error: null };
}

/** Columns that contain numbers or missing cells and at least one number. */
export function numericColumns(table: DataTable | null): string[] {
  if (!table) return [];
  return table.columns.filter((_, index) => {
    let numbers = 0;
    for (const row of table.rows) {
      const value = parseNumberCell(row[index]);
      if (value !== null && Number.isNaN(value)) return false;
      if (typeof value === 'number') numbers += 1;
    }
    return numbers > 0;
  });
}

/** Default target (last numeric column) and predictors (the remaining numeric columns). */
export function suggestColumns(table: DataTable | null): { target: string; predictors: string[] } {
  const numeric = numericColumns(table);
  if (!numeric.length) return { target: table?.columns[table.columns.length - 1] ?? '', predictors: [] };
  const target = numeric[numeric.length - 1];
  return { target, predictors: numeric.filter((name) => name !== target) };
}
