/**
 * Built-in, local token saving for text the model reads. Nothing here uses the network or calls a model.
 *
 * Three safe steps:
 *  - Uniform JSON is written as a TOON-style table (one header and plain rows), or as compact JSON when a table
 *    does not fit. The table keeps every value, so the meaning is unchanged.
 *  - Large tool output folds truly repeated lines next to each other ("line (repeated 12 times)") and removes
 *    trailing spaces. Only used when it saves a real number of characters.
 *  - Older chat context gets the same treatment before the context window guard decides what fits. The newest
 *    message, system instructions and everything the person typed stay exact.
 */
/** The shape this module reads. Kept here so tokenReduction has no import back to contextWindow (no cycle). */
export type ReducibleContextMessage = { role: string; content: string };

export type ReductionFormat = 'toon' | 'json' | 'repeated-lines' | 'whitespace' | 'none';

export interface ReductionResult {
  text: string;
  changed: boolean;
  format: ReductionFormat;
  originalChars: number;
  reducedChars: number;
  savedChars: number;
}

export interface CompactOptions {
  minChars?: number;
  minSavedChars?: number;
  minSavedRatio?: number;
  /** Allow a value-only cleanup, such as repeated-line folding. */
  allowText?: boolean;
}

export const TOOL_COMPACT_MIN_CHARS = 600;
export const TOOL_COMPACT_MIN_SAVED_CHARS = 120;
export const TOOL_COMPACT_MIN_SAVED_RATIO = 0.12;

const SAFE_KEY = /^[A-Za-z_][A-Za-z0-9_.-]*$/;
const NUMBER_LIKE = /^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
const NEEDS_QUOTE = /[",\\:\n\r\t|]|^\s|\s$/;
const TABLE_HEADER = /^([A-Za-z_][A-Za-z0-9_.-]*)?\[(\d+)\]\{([^}]*)\}:$/;

type Scalar = string | number | boolean | null;

function isPrimitive(value: unknown): value is Scalar {
  return value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function encodeScalar(value: Scalar): string | null {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : null;
  if (value === '') return '""';
  const lower = value.toLowerCase();
  const needsQuotes = lower === 'true' || lower === 'false' || lower === 'null'
    || NUMBER_LIKE.test(value) || NEEDS_QUOTE.test(value) || value.startsWith('-');
  return needsQuotes ? JSON.stringify(value) : value;
}

function encodeTable(rows: unknown[], name?: string): string | null {
  if (!rows.length || !rows.every(isPlainObject)) return null;
  const columns = Object.keys(rows[0]);
  if (!columns.length || !columns.every((key) => SAFE_KEY.test(key))) return null;
  const cells: string[][] = [];
  for (const row of rows) {
    if (Object.keys(row).length !== columns.length) return null;
    const line: string[] = [];
    for (const column of columns) {
      if (!Object.prototype.hasOwnProperty.call(row, column) || !isPrimitive(row[column])) return null;
      const encoded = encodeScalar(row[column]);
      if (encoded == null) return null;
      line.push(encoded);
    }
    cells.push(line);
  }
  const header = `${name ?? ''}[${rows.length}]{${columns.join(',')}}:`;
  return [header, ...cells.map((line) => `  ${line.join(',')}`)].join('\n');
}

/** TOON-style text for uniform arrays of objects, or for an object of simple fields and such arrays. Null when it does not fit. */
export function encodeToon(value: unknown): string | null {
  if (Array.isArray(value)) return encodeTable(value);
  if (!isPlainObject(value)) return null;
  const keys = Object.keys(value);
  if (!keys.length) return null;
  const lines: string[] = [];
  for (const key of keys) {
    if (!SAFE_KEY.test(key)) return null;
    const field = value[key];
    if (isPrimitive(field)) {
      const encoded = encodeScalar(field);
      if (encoded == null) return null;
      lines.push(`${key}: ${encoded}`);
    } else if (Array.isArray(field)) {
      const table = encodeTable(field, key);
      if (!table) return null;
      lines.push(table);
    } else {
      return null;
    }
  }
  return lines.join('\n');
}

function splitCells(row: string): string[] {
  const cells: string[] = [];
  let start = 0;
  let quoted = false;
  let escaped = false;
  for (let i = 0; i < row.length; i += 1) {
    const ch = row[i];
    if (escaped) { escaped = false; continue; }
    if (ch === '\\' && quoted) { escaped = true; continue; }
    if (ch === '"') { quoted = !quoted; continue; }
    if (ch === ',' && !quoted) { cells.push(row.slice(start, i)); start = i + 1; }
  }
  cells.push(row.slice(start));
  return cells;
}

function parseScalar(raw: string): Scalar {
  const text = raw.trim();
  if (text.startsWith('"')) {
    const parsed = JSON.parse(text);
    if (typeof parsed !== 'string') throw new Error('TOON string cell is not a string.');
    return parsed;
  }
  if (text === 'true') return true;
  if (text === 'false') return false;
  if (text === 'null') return null;
  if (NUMBER_LIKE.test(text)) return Number(text);
  return text;
}

function readTableRows(input: { lines: string[]; start: number; columns: string[]; count: number }): { rows: Record<string, Scalar>[]; next: number } {
  const { lines, start, columns, count } = input;
  if (start + count > lines.length) throw new Error('TOON table has fewer rows than its header says.');
  const rows: Record<string, Scalar>[] = [];
  for (let i = 0; i < count; i += 1) {
    const cells = splitCells(lines[start + i].trimStart());
    if (cells.length !== columns.length) throw new Error('TOON table row has the wrong number of cells.');
    const row: Record<string, Scalar> = {};
    columns.forEach((column, index) => { row[column] = parseScalar(cells[index]); });
    rows.push(row);
  }
  return { rows, next: start + count };
}

/** Reads the text encodeToon writes. Used by tests to prove the table keeps every value. */
export function decodeToon(text: string): unknown {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const first = TABLE_HEADER.exec(lines[0] ?? '');
  if (first && !first[1]) {
    const columns = first[3].split(',');
    const { rows, next } = readTableRows({ lines, start: 1, columns, count: Number(first[2]) });
    if (next !== lines.length) throw new Error('TOON text has extra lines after its table.');
    return rows;
  }
  const result: Record<string, unknown> = {};
  let i = 0;
  while (i < lines.length) {
    const header = TABLE_HEADER.exec(lines[i]);
    if (header) {
      const name = header[1];
      if (!name || Object.prototype.hasOwnProperty.call(result, name)) throw new Error('TOON table key is missing or repeated.');
      const parsed = readTableRows({ lines, start: i + 1, columns: header[3].split(','), count: Number(header[2]) });
      result[name] = parsed.rows;
      i = parsed.next;
      continue;
    }
    const colon = lines[i].indexOf(':');
    if (colon < 1) throw new Error('TOON line is not a key and value.');
    const key = lines[i].slice(0, colon).trim();
    if (!SAFE_KEY.test(key) || Object.prototype.hasOwnProperty.call(result, key)) throw new Error('TOON key is not valid or is repeated.');
    result[key] = parseScalar(lines[i].slice(colon + 1));
    i += 1;
  }
  return result;
}

function compactJsonText(text: string): { text: string; format: 'toon' | 'json' } | null {
  let parsed: unknown;
  try { parsed = JSON.parse(text.trim()); } catch { return null; }
  if (!Array.isArray(parsed) && !isPlainObject(parsed)) return null;
  const toon = encodeToon(parsed);
  const original = text.length;
  if (toon && toon.length < original) return { text: toon, format: 'toon' };
  const compact = JSON.stringify(parsed);
  if (compact && compact.length < original) return { text: compact, format: 'json' };
  return null;
}

function foldLines(text: string): { text: string; repeated: boolean } {
  const rawLines = text.replace(/\r\n?/g, '\n').split('\n');
  const out: string[] = [];
  let repeated = false;
  let i = 0;
  while (i < rawLines.length) {
    const line = rawLines[i].replace(/[ \t]+$/, '');
    let j = i + 1;
    while (j < rawLines.length && rawLines[j].replace(/[ \t]+$/, '') === line) j += 1;
    const count = j - i;
    if (line === '') {
      out.push('');
    } else if (count > 1) {
      const folded = `${line} (repeated ${count} times)`;
      if (folded.length < line.length * count) { out.push(folded); repeated = true; }
      else for (let n = 0; n < count; n += 1) out.push(line);
    } else {
      out.push(line);
    }
    i = j;
  }
  return { text: out.join('\n'), repeated };
}

function unchanged(text: string): ReductionResult {
  return { text, changed: false, format: 'none', originalChars: text.length, reducedChars: text.length, savedChars: 0 };
}

/**
 * Shrinks one tool result when it really gets smaller. JSON gets the table format; other text gets repeated-line
 * folding. A result that does not save enough is returned exactly as it was.
 */
export function compactToolOutput(text: string, options: CompactOptions = {}): ReductionResult {
  const minChars = options.minChars ?? TOOL_COMPACT_MIN_CHARS;
  const minSavedChars = options.minSavedChars ?? TOOL_COMPACT_MIN_SAVED_CHARS;
  const minSavedRatio = options.minSavedRatio ?? TOOL_COMPACT_MIN_SAVED_RATIO;
  if (text.length < minChars) return unchanged(text);
  let best: { text: string; format: 'toon' | 'json' | 'repeated-lines' | 'whitespace' } | null = compactJsonText(text);
  if (options.allowText !== false) {
    const folded = foldLines(text);
    if (folded.text.length < text.length) {
      const candidate = { text: folded.text, format: folded.repeated ? 'repeated-lines' as const : 'whitespace' as const };
      if (!best || candidate.text.length < best.text.length) best = candidate;
    }
  }
  if (!best) return unchanged(text);
  const savedChars = text.length - best.text.length;
  if (savedChars < minSavedChars || savedChars / text.length < minSavedRatio) return unchanged(text);
  return { text: best.text, changed: true, format: best.format, originalChars: text.length, reducedChars: best.text.length, savedChars };
}

/** Plain words about what was saved, for the note beside a compressed tool result. */
export function describeReduction(format: ReductionFormat): string {
  switch (format) {
    case 'toon': return 'uniform JSON written as a compact table';
    case 'json': return 'JSON compacted';
    case 'repeated-lines': return 'repeated lines folded';
    case 'whitespace': return 'extra whitespace removed';
    default: return 'no change';
  }
}

/** Cleanup for an older message before it is sent again. Short text, person-typed text and the newest turn stay exact. */
export function compactContextContent(content: string, role: string): string {
  if (role === 'system' || role === 'user' || content.length < TOOL_COMPACT_MIN_CHARS) return content;
  const result = compactToolOutput(content, { minChars: TOOL_COMPACT_MIN_CHARS, minSavedChars: 80, minSavedRatio: 0.1 });
  return result.changed ? result.text : content;
}

/** Applies the older-context cleanup while leaving system instructions, person-typed text and the newest message untouched. */
export function reduceOlderContextMessages<T extends ReducibleContextMessage>(messages: T[]): T[] {
  const newestIndex = messages.reduce((last, message, index) => (message.role === 'system' ? last : index), -1);
  let changed = false;
  const out = messages.map((message, index) => {
    if (index === newestIndex || message.role === 'system' || message.role === 'user') return message;
    const content = compactContextContent(message.content, message.role);
    if (content === message.content) return message;
    changed = true;
    return { ...message, content };
  });
  return changed ? out : messages;
}
