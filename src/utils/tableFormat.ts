/** Table formats for copy and paste between Atlantis and other apps: TSV, CSV, HTML and parsing paste back. Pure. */
export type TableRows = string[][];

/** Escapes one cell for HTML. */
const escapeHtml = (value: string): string => value
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
  .replace(/\r?\n/g, '<br>');

/** An HTML table that other apps (word processors, notes, web pages, spreadsheets) paste as a real table. */
export function tableToHtml(rows: TableRows): string {
  if (!rows.length) return '';
  const width = Math.max(1, ...rows.map((r) => r.length));
  const cell = (tag: 'th' | 'td', value: string) => `<${tag}>${escapeHtml(value ?? '')}</${tag}>`;
  const line = (r: string[], tag: 'th' | 'td') => `<tr>${Array.from({ length: width }, (_, i) => cell(tag, r[i] ?? '')).join('')}</tr>`;
  const head = `<thead>${line(rows[0], 'th')}</thead>`;
  const body = rows.length > 1 ? `<tbody>${rows.slice(1).map((r) => line(r, 'td')).join('')}</tbody>` : '';
  return `<table border="1" cellspacing="0" cellpadding="4">${head}${body}</table>`;
}

/** One field with RFC 4180 quoting when it holds the delimiter, a quote or a line break. */
/** A spreadsheet runs a cell that starts like a formula. Signed numbers and amounts are left alone. */
export const asText = (value: string): string =>
  /^[=@\t\r]/.test(value) || (/^[+-]./.test(value) && !/^[+-]\s?[$£€]?[\d.,\s]+%?$/.test(value)) ? `'${value}` : value;

function quoteField(raw: string, delimiter: string): string {
  const value = asText(raw);
  if (value.includes(delimiter) || /["\n\r]/.test(value) || /^\s|\s$/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

/** RFC 4180 CSV text. */
export function tableToCsv(rows: TableRows): string {
  return rows.map((r) => r.map((c) => quoteField(c ?? '', ',')).join(',')).join('\r\n');
}

/** Tab-separated text: pastes into spreadsheets as cells. Fields with tabs or new lines are quoted. */
export function tableToTsv(rows: TableRows): string {
  return rows.map((r) => r.map((c) => quoteField(c ?? '', '\t')).join('\t')).join('\n');
}

/** Parses delimited text (CSV or TSV) with quoted fields, commas/tabs, quotes and new lines. */
function parseDelimited(text: string, delimiter: string): TableRows {
  const rows: TableRows = [];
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
    else if (ch === delimiter) { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const decodeHtml = (value: string): string => value
  .replace(/<br\s*\/?>/gi, '\n')
  .replace(/<\/(p|div|li)>/gi, '\n')
  .replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/gi, ' ')
  .replace(/&quot;/gi, '"')
  .replace(/&#39;|&apos;/gi, "'")
  .replace(/&lt;/gi, '<')
  .replace(/&gt;/gi, '>')
  .replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_m, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&amp;/gi, '&')
  .replace(/[ \t]+\n/g, '\n')
  .replace(/\n{3,}/g, '\n\n')
  .trim();

/** Reads the first HTML table in a clipboard HTML fragment. Returns null when there is no table. */
export function parseHtmlTable(html: string): TableRows | null {
  if (!/<table\b/i.test(html)) return null;
  const table = html.match(/<table\b[^>]*>([\s\S]*?)<\/table>/i);
  if (!table) return null;
  const rows: TableRows = [];
  for (const tr of table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells: string[] = [];
    for (const td of tr[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)) cells.push(decodeHtml(td[1]));
    if (cells.length) rows.push(cells);
  }
  if (!rows.length) return null;
  const width = Math.max(...rows.map((r) => r.length));
  return rows.map((r) => [...r, ...Array(width - r.length).fill('')]);
}

/** Rows from clipboard text and optional HTML: HTML tables win, then TSV, then CSV, then one cell per line. */
export function parseClipboardTable(text: string, html?: string): TableRows {
  const fromHtml = (html ? parseHtmlTable(html) : null) ?? parseHtmlTable(text);
  if (fromHtml && fromHtml.length) return fromHtml;
  const raw = text.replace(/\r\n?/g, '\n');
  if (!raw.trim()) return [];
  const trimmed = raw.endsWith('\n') ? raw.slice(0, -1) : raw;
  const delimiter = trimmed.includes('\t') ? '\t' : trimmed.includes(',') ? ',' : '';
  const rows = delimiter ? parseDelimited(trimmed, delimiter) : trimmed.split('\n').map((line) => [line]);
  // Drop a final row that is completely empty (a trailing newline the user did not intend).
  while (rows.length > 1 && rows[rows.length - 1].every((cell) => cell === '')) rows.pop();
  const width = Math.max(1, ...rows.map((r) => r.length));
  return rows.map((r) => [...r, ...Array(width - r.length).fill('')]);
}
