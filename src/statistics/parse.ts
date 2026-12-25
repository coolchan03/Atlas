/** Reading pasted CSV or tab-separated tables and numeric cells for regression. No native code. */
import type { DataTable } from './types';

const MISSING = new Set(['', 'na', 'n/a', 'nan', 'null', 'none', '-', '.']);

/** True when text is a missing-data marker (blank, NA, null and similar). */
export function isMissingCell(raw: string | null | undefined): boolean {
  return raw === null || raw === undefined || MISSING.has(String(raw).trim().toLowerCase());
}

/** Reads a numeric cell. Returns null for a missing cell and NaN for text that is not a number. */
export function parseNumberCell(raw: string | null | undefined): number | null {
  if (isMissingCell(raw)) return null;
  let text = String(raw).trim();
  if (/^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(text)) text = text.replace(/,/g, '');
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

function splitRows(text: string, delimiter: string): { rows: string[][]; error: string | null } {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const finishRow = () => {
    row.push(cell);
    cell = '';
    if (row.some((value) => value.trim().length > 0)) rows.push(row.map((value) => value.trim()));
    row = [];
  };
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i += 1; }
      else if (ch === '"') { quoted = false; }
      else cell += ch;
    } else if (ch === '"' && cell.trim() === '') {
      quoted = true;
      cell = '';
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      finishRow();
    } else {
      cell += ch;
    }
  }
  if (quoted) return { rows: [], error: 'A quoted value is not closed. Check the double quotes.' };
  if (cell.length > 0 || row.length > 0) finishRow();
  return { rows, error: null };
}

/**
 * Parses pasted CSV or TSV text. The first row holds column names; later rows are data.
 * Blank lines are skipped and short rows are padded with empty cells (missing values).
 */
export function parseDataText(text: string): { table: DataTable | null; error: string | null } {
  if (!text.trim()) return { table: null, error: 'Paste a table with a header row and at least one data row.' };
  const delimiter = delimiterOf(text);
  const split = splitRows(text, delimiter);
  if (split.error) return { table: null, error: split.error };
  const nonempty = split.rows.filter((row) => row.some((value) => value.trim().length > 0));
  if (nonempty.length < 2) return { table: null, error: 'Add a header row and at least one data row.' };
  const columns = nonempty[0].map((name) => name.trim());
  if (columns.some((name) => !name)) return { table: null, error: 'Every column needs a name in the first row.' };
  if (new Set(columns).size !== columns.length) {
    const repeated = columns.find((name, i) => columns.indexOf(name) !== i);
    return { table: null, error: `The column name "${repeated}" appears more than once. Make each name unique.` };
  }
  const rows: string[][] = [];
  for (let i = 1; i < nonempty.length; i += 1) {
    const row = nonempty[i];
    if (row.length > columns.length) {
      return { table: null, error: `Data row ${i} has ${row.length} values but the header has ${columns.length} columns.` };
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
