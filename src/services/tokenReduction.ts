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

/** Content kinds that must stay word-for-word exact: never compressed, folded or trimmed. */
export type ProtectedTextReason = 'fenced-code' | 'source-code' | 'legal-tax' | 'financial-figures' | 'citations';

const FENCED_CODE = /(^|\n)\s*(?:```|~~~)/;
const SOURCE_CODE = /(^|\n)\s*(?:import\s+[\w{*'"]|export\s+(?:default\s+)?(?:function|class|const|let|var|interface|type)|from\s+['"][^'"]+['"]|#include\b|package\s+\w+|def\s+\w+\s*\(|class\s+\w+\s*[(:]|function\s+[\w$]*\s*\(|(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*=|public\s+(?:static\s+)?[\w<>]+\s+\w+\s*\()/m;
const CODE_LIKE_LINE = /(?:=>|\b(?:function|class|return|const|let|var|import|export)\b|\b(?:def|lambda)\s+[\w$]*\s*[:=(]|#include\b)/m;
const LEGAL_TAX = /\b(?:statute|legislation|regulation|tax(?:es|able|ation)?|irs|hmrc|deductible|deduction|exemption|legal advice|attorney|lawyer|liability|warranty|compliance|jurisdiction|penalt(?:y|ies)|invoice)\b|§/i;
const FINANCIAL_FIGURES = /(?:[$€£¥₹]\s?-?\d|\b(?:usd|eur|gbp|jpy|inr|cad|aud|chf|cny)\s?-?\d|\b(?:price|amount|balance|total|cost|fee|interest rate|revenue|profit|income|loss|debit|credit|net worth|market cap|return|drawdown|sharpe|eps|dividend|yield|premium|salary|wage|deduction|tax)\b[^\n]{0,24}\d|\d[^\n]{0,12}\b(?:percent|dollars|euros|pounds|shares)\b)/i;
const CITATIONS = /(?:\bdoi:\s*10\.\d{4,}|\[\d+\]|\(\s*[A-Z][A-Za-z-]+(?:\s+et\s+al\.)?,?\s+(?:19|20)\d{2}\s*\))/;

/**
 * Lists the reasons text must stay exact, or an empty list when it is safe to compress. Pure. Conservative on
 * purpose: a wrong skip costs a few tokens; a wrong change can alter code, law, money or a citation.
 */
export function protectedTextReasons(text: string): ProtectedTextReason[] {
  const reasons: ProtectedTextReason[] = [];
  if (FENCED_CODE.test(text)) reasons.push('fenced-code');
  if (SOURCE_CODE.test(text) || (text.length >= TOOL_COMPACT_MIN_CHARS && CODE_LIKE_LINE.test(text))) reasons.push('source-code');
  if (LEGAL_TAX.test(text)) reasons.push('legal-tax');
  if (FINANCIAL_FIGURES.test(text)) reasons.push('financial-figures');
  if (CITATIONS.test(text)) reasons.push('citations');
  return reasons;
}

/** True when any content guard says this text must stay exact. Pure. */
export function isProtectedText(text: string): boolean {
  return protectedTextReasons(text).length > 0;
}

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
    // A line with a number, identifier, link or code punctuation is never folded: the reader needs every exact token.
    const keepEveryCopy = /[0-9]|https?:\/\/|[{}[\]()=;<>]|^[\w.$/-]+$/.test(line);
    if (line === '') {
      out.push('');
    } else if (count > 1 && !keepEveryCopy) {
      const folded = `${line} (repeated ${count} times)`;
      if (folded.length < line.length * count) { out.push(folded); repeated = true; }
      else for (let n = 0; n < count; n += 1) out.push(line);
    } else {
      for (let n = 0; n < count; n += 1) out.push(line);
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
  // Code, legal/tax text, financial figures and citations stay exact, even when folding would save space.
  if (isProtectedText(text)) return unchanged(text);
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
  if (isProtectedText(content)) return content;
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

export interface TokenReductionBenchmarkItem {
  id: string; category: string; description: string;
  format: ReductionFormat; changed: boolean; expectedChanged: boolean;
  originalChars: number; reducedChars: number; savedChars: number; savedRatio: number;
  /** True when every value, number, word or line in the input survived in the output. */
  preserved: boolean;
  /** True when the change (or no change) matched what this fixture expects. */
  changedAsExpected: boolean;
  reasons: ProtectedTextReason[];
}

export interface TokenReductionBenchmarkResult {
  items: TokenReductionBenchmarkItem[];
  totalOriginalChars: number; totalReducedChars: number; totalSavedChars: number; totalSavedRatio: number;
  changedCount: number; protectedCount: number;
  /** Every fixture kept its content exact (including no-op fixtures). */
  allPreserved: boolean;
  /** Every fixture kept its content exact and behaved as expected. */
  allPassed: boolean;
}

export interface TokenReductionFixture {
  id: string; category: string; description: string; input: string;
  expectedChanged: boolean; expectedFormat?: ReductionFormat;
  verify: (input: string, result: ReductionResult) => boolean;
}

const sameJson = (left: unknown, right: unknown): boolean => JSON.stringify(left) === JSON.stringify(right);

function jsonPreserved(input: string, result: ReductionResult): boolean {
  try {
    const original = JSON.parse(input);
    if (result.format === 'toon') return sameJson(decodeToon(result.text), original);
    return sameJson(JSON.parse(result.text), original);
  } catch { return false; }
}

function repeatCount(lines: string[], line: string): number {
  return lines.reduce((count, value) => count + (value === line ? 1 : 0), 0);
}

/** Checks every folded line marker and exact line, and that the counts add up to every original line. */
function foldedLinesPreserved(input: string, result: ReductionResult): boolean {
  const original = input.split('\n');
  const reduced = result.text.split('\n');
  const covered = new Map<string, number>();
  for (const line of reduced) {
    const marker = /^(.*) \(repeated (\d+) times\)$/.exec(line);
    if (marker) {
      const run = Number(marker[2]);
      if (!original.includes(marker[1]) || run < 2) return false;
      covered.set(marker[1], (covered.get(marker[1]) ?? 0) + run);
    } else if (original.includes(line)) {
      covered.set(line, (covered.get(line) ?? 0) + 1);
    } else {
      return false;
    }
  }
  for (const line of new Set(original)) {
    if (covered.get(line) !== repeatCount(original, line)) return false;
  }
  return true;
}

function unchangedFixture(fixture: { id: string; category: string; description: string; input: string }): TokenReductionFixture {
  return {
    ...fixture, expectedChanged: false, expectedFormat: 'none',
    verify: (text, result) => !result.changed && result.text === text,
  };
}

const UNIFORM_ROWS = Array.from({ length: 10 }, (_, i) => ({
  name: `Item ${String.fromCharCode(65 + i)}`, state: i % 2 ? 'open' : 'closed', score: (i + 1) / 2, active: i % 3 !== 0,
}));
const REPEATED_LOG = [
  ...Array.from({ length: 50 }, () => 'connection waiting for worker'),
  'worker started',
  ...Array.from({ length: 30 }, () => 'connection waiting for worker'),
].join('\n');
const FENCED_PAYLOAD = ['Here is the function to check:', '', '```ts', ...Array.from({ length: 22 }, () => 'const total = items.reduce((sum, item) => sum + item.price, 0);'), '```', '', 'Call it after the list is ready.'].join('\n');
const SOURCE_PAYLOAD = Array.from({ length: 28 }, () => 'export function parseOrder(raw: string) { return JSON.parse(raw); }').join('\n');
const LEGAL_PAYLOAD = Array.from({ length: 14 }, () => 'Under Internal Revenue Code § 162, a business tax deduction needs a receipt. The IRS rule applies to the tax year.').join('\n');
const FINANCIAL_PAYLOAD = Array.from({ length: 16 }, () => 'Invoice 2041: balance due $1,250.50, tax $100.00, total amount 1350.50 USD.').join('\n');
const CITATION_PAYLOAD = Array.from({ length: 14 }, () => 'The trial found a small effect [1]. A second study agreed (Smith, 2024). doi:10.1000/example.1').join('\n');
const WHITESPACE_PAYLOAD = Array.from({ length: 50 }, (_, i) => `value ${String.fromCharCode(97 + (i % 26))}     `).join('\n');
const UNIQUE_PAYLOAD = Array.from({ length: 40 }, (_, i) => `unique line ${String.fromCharCode(97 + (i % 26))} ${String.fromCharCode(65 + Math.floor(i / 26))}`).join('\n');

/** Local fixture corpus. It measures character savings and exact fidelity, never model answer quality. */
export const TOKEN_REDUCTION_FIXTURES: TokenReductionFixture[] = [
  {
    id: 'uniform-json', category: 'json', description: 'Uniform rows become a TOON table with the same values.',
    input: JSON.stringify({ users: UNIFORM_ROWS, count: UNIFORM_ROWS.length }, null, 2), expectedChanged: true, expectedFormat: 'toon', verify: jsonPreserved,
  },
  {
    id: 'nested-json', category: 'json', description: 'Nested JSON becomes compact JSON with the same data.',
    input: JSON.stringify({ config: { retries: 3, mode: 'safe', nested: { depth: 2, label: 'alpha', options: Array.from({ length: 24 }, (_, i) => `option ${String.fromCharCode(97 + (i % 26))}`) } }, flags: [true, false, null], labels: Array.from({ length: 20 }, (_, i) => `label ${String.fromCharCode(97 + i)}`), version: 2 }, null, 2), expectedChanged: true, expectedFormat: 'json', verify: jsonPreserved,
  },
  {
    id: 'repeated-log', category: 'text', description: 'Repeated plain log lines fold with an exact count.',
    input: REPEATED_LOG, expectedChanged: true, expectedFormat: 'repeated-lines', verify: foldedLinesPreserved,
  },
  {
    id: 'trailing-whitespace', category: 'text', description: 'Trailing spaces are removed without touching words.',
    input: WHITESPACE_PAYLOAD, expectedChanged: true, expectedFormat: 'whitespace',
    verify: (input, result) => result.text === input.split('\n').map((line) => line.replace(/[ \t]+$/, '')).join('\n'),
  },
  unchangedFixture({ id: 'fenced-code', category: 'protected', description: 'A fenced code block stays exact.', input: FENCED_PAYLOAD }),
  unchangedFixture({ id: 'source-code', category: 'protected', description: 'A source code payload stays exact.', input: SOURCE_PAYLOAD }),
  unchangedFixture({ id: 'legal-tax', category: 'protected', description: 'Legal and tax wording with section numbers stays exact.', input: LEGAL_PAYLOAD }),
  unchangedFixture({ id: 'financial-figures', category: 'protected', description: 'Invoice, tax and money figures stay exact.', input: FINANCIAL_PAYLOAD }),
  unchangedFixture({ id: 'citations', category: 'protected', description: 'Citation markers, author years and DOIs stay exact.', input: CITATION_PAYLOAD }),
  unchangedFixture({ id: 'short-output', category: 'no-op', description: 'Short output below the floor stays exact.', input: 'small result' }),
  {
    id: 'unique-text', category: 'no-op', description: 'Text with no repeated lines or savings stays exact.',
    input: UNIQUE_PAYLOAD, expectedChanged: false, expectedFormat: 'none', verify: (text, result) => !result.changed && result.text === text,
  },
];

/** Runs the local fixture corpus through compactToolOutput. Pure; no network, model or storage access. */
export function benchmarkTokenReduction(fixtures: TokenReductionFixture[] = TOKEN_REDUCTION_FIXTURES): TokenReductionBenchmarkResult {
  const items: TokenReductionBenchmarkItem[] = fixtures.map((fixture) => {
    const result = compactToolOutput(fixture.input);
    const reasons = protectedTextReasons(fixture.input);
    const preserved = fixture.verify(fixture.input, result);
    const formatOk = !fixture.expectedFormat || fixture.expectedFormat === result.format;
    const changedAsExpected = result.changed === fixture.expectedChanged && formatOk;
    return {
      id: fixture.id, category: fixture.category, description: fixture.description,
      format: result.format, changed: result.changed, expectedChanged: fixture.expectedChanged,
      originalChars: result.originalChars, reducedChars: result.reducedChars, savedChars: result.savedChars,
      savedRatio: result.originalChars ? Math.round((result.savedChars / result.originalChars) * 10000) / 10000 : 0,
      preserved, changedAsExpected, reasons,
    };
  });
  const totalOriginalChars = items.reduce((sum, item) => sum + item.originalChars, 0);
  const totalReducedChars = items.reduce((sum, item) => sum + item.reducedChars, 0);
  const totalSavedChars = totalOriginalChars - totalReducedChars;
  return {
    items, totalOriginalChars, totalReducedChars, totalSavedChars,
    totalSavedRatio: totalOriginalChars ? Math.round((totalSavedChars / totalOriginalChars) * 10000) / 10000 : 0,
    changedCount: items.filter((item) => item.changed).length,
    protectedCount: items.filter((item) => item.reasons.length > 0).length,
    allPreserved: items.every((item) => item.preserved),
    allPassed: items.every((item) => item.preserved && item.changedAsExpected),
  };
}
