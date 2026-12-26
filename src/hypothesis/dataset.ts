/**
 * CSV import and dataset profiling for Hypothesis Lab. Parses user-owned files (no network), records source and
 * as-of metadata, counts missing cells and makes a stable hash so a run can be reproduced. XLSX is refused with a
 * plain message: save it as CSV first (no spreadsheet engine is bundled).
 */
import { sha256 } from 'js-sha256';
import type { Cell, ColumnType, DataRow, DataSourceMeta, DatasetColumn, ParsedDataset } from './types';
import type { DataTable } from '../statistics/types';

export const MAX_CSV_CHARS = 400_000;
export const MAX_CSV_ROWS = 5000;
const MISSING = new Set(['', 'na', 'n/a', 'nan', 'null', 'none', '-', '--', 'missing', '.']);

export interface CsvTable { header: string[]; rows: string[][]; delimiter: string; warnings: string[] }

export interface ParseDatasetInput {
  text: string;
  fileName?: string;
  source?: Partial<DataSourceMeta>;
  now?: string;
}

export type ParseDatasetResult = { ok: true; dataset: ParsedDataset } | { ok: false; error: string };

export function isMissingToken(value: string): boolean {
  return MISSING.has(value.trim().toLowerCase());
}

/** Reads a number with optional currency sign, thousands separators, percent sign or accounting parentheses. */
export function parseNumberCell(raw: string): number | null {
  let text = raw.trim();
  if (!text || isMissingToken(text)) return null;
  let sign = 1;
  if (/^\(.*\)$/.test(text)) { sign = -1; text = text.slice(1, -1).trim(); }
  let percent = false;
  if (text.endsWith('%')) { percent = true; text = text.slice(0, -1).trim(); }
  text = text.replace(/[$£€¥₹]/g, '').replace(/,/g, '').replace(/^\+/, '').trim();
  if (!/^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)) return null;
  const value = Number(text) * sign;
  if (!Number.isFinite(value)) return null;
  return percent ? value / 100 : value;
}

function validYmd(year: number, month: number, day: number): string | null {
  const ms = Date.UTC(year, month - 1, day);
  const d = new Date(ms);
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Reads common date forms to YYYY-MM-DD. Month-only and year-only dates become the first day. Pure. */
export function parseDateCell(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ]\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.exec(text);
  if (m) return validYmd(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(text);
  if (m) return validYmd(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{4})-(\d{1,2})$/.exec(text);
  if (m) return validYmd(Number(m[1]), Number(m[2]), 1);
  m = /^(\d{4})$/.exec(text);
  if (m && Number(m[1]) >= 1800 && Number(m[1]) <= 2200) return validYmd(Number(m[1]), 1, 1);
  return null;
}

export const dateMs = (iso: string): number => Date.parse(`${iso}T00:00:00Z`);

function detectDelimiter(line: string): string {
  const counts: Array<[string, number]> = [',', ';', '\t'].map((d) => [d, line.split(d).length - 1]);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ',';
}

interface CsvScan { records: string[][]; row: string[]; cell: string; quoted: boolean; delimiter: string }

function pushCell(state: CsvScan): void {
  state.row.push(state.cell);
  state.cell = '';
}

function pushRow(state: CsvScan): void {
  state.row.push(state.cell);
  state.cell = '';
  if (state.row.some((value) => value.trim() !== '')) state.records.push(state.row);
  state.row = [];
}

function scanQuoted(clean: string, index: number, state: CsvScan): number {
  const ch = clean[index];
  if (ch === '"' && clean[index + 1] === '"') { state.cell += '"'; return index + 2; }
  if (ch === '"') { state.quoted = false; return index + 1; }
  state.cell += ch;
  return index + 1;
}

function scanPlain(clean: string, index: number, state: CsvScan): number {
  const ch = clean[index];
  if (ch === '"' && state.cell === '') { state.quoted = true; return index + 1; }
  if (ch === state.delimiter) { pushCell(state); return index + 1; }
  if (ch === '\n' || ch === '\r') {
    const skip = ch === '\r' && clean[index + 1] === '\n' ? 2 : 1;
    pushRow(state);
    return index + skip;
  }
  state.cell += ch;
  return index + 1;
}

/** Parses RFC 4180-style text: quoted cells, doubled quotes, newlines inside quotes, CRLF and a BOM. */
export function parseCsvText(text: string): CsvTable {
  const clean = text.replace(/^\uFEFF/, '');
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = detectDelimiter(firstLine);
  const state: CsvScan = { records: [], row: [], cell: '', quoted: false, delimiter };
  let cursor = 0;
  while (cursor < clean.length) cursor = state.quoted ? scanQuoted(clean, cursor, state) : scanPlain(clean, cursor, state);
  if (state.quoted) throw new Error('A quoted cell is not closed.');
  if (state.cell !== '' || state.row.length) pushRow(state);
  const { records } = state;
  if (!records.length) throw new Error('The CSV is empty. Add a header row and at least one data row.');
  const rawHeader = records[0].map((name) => name.trim());
  const header = rawHeader.map((name, colIndex) => name || `column_${colIndex + 1}`);
  const width = header.length;
  const warnings: string[] = [];
  const rows = records.slice(1).map((r) => {
    if (r.length > width) warnings.push(`A row had ${r.length} cells but the header has ${width}; extra cells were ignored.`);
    return width > r.length ? [...r, ...Array(width - r.length).fill('')] : r.slice(0, width);
  });
  if (new Set(header).size !== header.length) throw new Error('Column names must be different from each other.');
  return { header, rows, delimiter, warnings: [...new Set(warnings)] };
}

function inferType(values: string[]): ColumnType {
  const present = values.filter((v) => !isMissingToken(v));
  if (!present.length) return 'text';
  const numeric = present.filter((v) => parseNumberCell(v) != null).length;
  if (numeric / present.length >= 0.8) return 'number';
  const dates = present.filter((v) => parseDateCell(v) != null).length;
  return dates / present.length >= 0.8 ? 'date' : 'text';
}

function convertCell(raw: string, type: ColumnType): { value: Cell; missing: boolean } {
  if (isMissingToken(raw)) return { value: null, missing: true };
  if (type === 'number') {
    const n = parseNumberCell(raw);
    return n == null ? { value: null, missing: true } : { value: n, missing: false };
  }
  if (type === 'date') {
    const d = parseDateCell(raw);
    return d == null ? { value: null, missing: true } : { value: d, missing: false };
  }
  return { value: raw.trim(), missing: false };
}

function describeColumns(table: CsvTable): { columns: DatasetColumn[]; rows: DataRow[] } {
  const rows: DataRow[] = table.rows.map(() => ({}));
  const columns = table.header.map((name, col) => {
    const type = inferType(table.rows.map((r) => r[col] ?? ''));
    let missing = 0;
    let min: number | undefined;
    let max: number | undefined;
    table.rows.forEach((r, rowIndex) => {
      const converted = convertCell(r[col] ?? '', type);
      rows[rowIndex][name] = converted.value;
      if (converted.missing) { missing++; return; }
      if (type === 'number' && typeof converted.value === 'number') {
        min = min === undefined ? converted.value : Math.min(min, converted.value);
        max = max === undefined ? converted.value : Math.max(max, converted.value);
      }
    });
    const column: DatasetColumn = { name, type, missing };
    if (min !== undefined) column.min = min;
    if (max !== undefined) column.max = max;
    return column;
  });
  return { columns, rows };
}

export const hashText = (text: string): string => sha256(text);

export function defaultSource(input: ParseDatasetInput): DataSourceMeta {
  const given = input.source ?? {};
  return {
    source: (given.source ?? input.fileName ?? 'Pasted CSV').trim() || 'Pasted CSV',
    license: (given.license ?? '').trim(),
    asOf: (given.asOf ?? '').trim(),
    revision: (given.revision ?? '').trim(),
    retrievedAt: given.retrievedAt ?? input.now ?? new Date().toISOString(),
  };
}

function sourceWarnings(source: DataSourceMeta): string[] {
  const out: string[] = [];
  if (!source.license) out.push('The data license is blank. Record the license before you trust or share the result.');
  if (!source.asOf) out.push('The data as-of date is blank. Record the snapshot or release date.');
  return out;
}

/** Parses a pasted or loaded CSV into a typed dataset. Refuses XLSX with a plain instruction. Pure. */
export function parseDataset(input: ParseDatasetInput): ParseDatasetResult {
  const text = input.text ?? '';
  if (!text.trim()) return { ok: false, error: 'Add CSV text or import a CSV file first.' };
  if (text.startsWith('PK\u0003\u0004')) return { ok: false, error: 'XLSX files cannot be read here. In your spreadsheet app use Save as or Export, choose CSV, then import that file.' };
  if (text.length > MAX_CSV_CHARS) return { ok: false, error: `The CSV is too large (${text.length} characters; limit ${MAX_CSV_CHARS}).` };
  let table: CsvTable;
  try { table = parseCsvText(text); } catch (error: any) { return { ok: false, error: String(error?.message ?? error) }; }
  if (table.header.length < 2) return { ok: false, error: 'Add at least two columns: one date or feature column and one target column.' };
  if (!table.rows.length) return { ok: false, error: 'Add at least one data row below the header.' };
  if (table.rows.length > MAX_CSV_ROWS) return { ok: false, error: `The CSV has ${table.rows.length} rows; the limit is ${MAX_CSV_ROWS}.` };
  const { columns, rows } = describeColumns(table);
  const source = defaultSource(input);
  const warnings = [...table.warnings, ...sourceWarnings(source)];
  for (const col of columns) {
    if (col.missing === rows.length) warnings.push(`Column "${col.name}" has no usable values.`);
  }
  const hash = hashText(JSON.stringify({ header: table.header, rows }));
  return { ok: true, dataset: { columns, rows, rowCount: rows.length, hash, warnings, source, rawHeader: table.header } };
}

/** Short plain summary of the table: rows, columns and missing share. */
export function datasetSummary(dataset: ParsedDataset): string {
  const totalCells = dataset.rowCount * dataset.columns.length;
  const missing = dataset.columns.reduce((sum, col) => sum + col.missing, 0);
  const share = totalCells ? Math.round((missing / totalCells) * 100) : 0;
  return `${dataset.rowCount} rows, ${dataset.columns.length} columns, ${missing} missing cells (${share}%).`;
}

/** Numeric feature columns in the table, in file order. Pure. */
export function numericColumns(dataset: ParsedDataset): string[] {
  return dataset.columns.filter((column) => column.type === 'number').map((column) => column.name);
}

/** First date-like column, if any. Pure. */
export function findDateColumn(dataset: ParsedDataset): string | undefined {
  return dataset.columns.find((column) => column.type === 'date')?.name;
}

/** Finds a column whose name suggests when the row's values became known (release or availability date). */
export function findAvailabilityColumn(dataset: ParsedDataset): string | undefined {
  const match = dataset.columns.find((column) => /available|release|released|as_of|asof|published|vintage/i.test(column.name));
  return match && match.type === 'date' ? match.name : undefined;
}

/** Suggested target column: a target, return, price, rate or value column, else the last numeric column. */
export function suggestTarget(dataset: ParsedDataset): string {
  const numeric = numericColumns(dataset);
  const hints = ['target', 'return', 'ret', 'price', 'value', 'rate', 'inflation', 'yield', 'sales', 'outcome', 'label'];
  const lower = numeric.map((name) => name.toLowerCase());
  for (const hint of hints) {
    const exact = lower.findIndex((name) => name === hint);
    if (exact >= 0) return numeric[exact];
  }
  for (const hint of hints) {
    const pattern = new RegExp(`(^|_)${hint}(s|es)?($|_)`, 'i');
    const found = numeric.find((name) => pattern.test(name));
    if (found) return found;
  }
  return numeric[numeric.length - 1] ?? '';
}

/** Convert a parsed Hypothesis dataset to the shared DataTable shape for analysis. Pure. */
export function datasetToTable(dataset: ParsedDataset): DataTable {
  const columns = dataset.columns.map((column) => column.name);
  const rows = dataset.rows.map((row) => columns.map((name) => {
    const value = row[name];
    if (value === null || value === undefined) return '';
    return String(value);
  }));
  return { columns, rows };
}

function csvTextCell(value: Cell): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  if (!/[",\r\n]/.test(text)) return text;
  return `"${text.replace(/"/g, '""')}"`;
}

/** Serialize a parsed Hypothesis dataset back to CSV for the Statistics handoff. Pure. */
export function datasetToCsv(dataset: ParsedDataset): string {
  const columns = dataset.columns.map((column) => column.name);
  const lines = [columns.map(csvTextCell).join(',')];
  for (const row of dataset.rows) lines.push(columns.map((name) => csvTextCell(row[name] ?? null)).join(','));
  return `${lines.join('\n')}\n`;
}
