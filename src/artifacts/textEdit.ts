/**
 * Text edits the document and code editors make through their own buttons: bold, italic, headings, lists, links, find and
 * replace, go to line, indent. Each takes the text and the selection and returns the new text and selection, so the editors
 * stay thin and the edits are tested here. None of this runs AI.
 */
export interface Sel { start: number; end: number }
export interface Edit { text: string; selection: Sel }

const clampSel = (text: string, s: Sel): Sel => {
  const a = Math.max(0, Math.min(text.length, s.start));
  const b = Math.max(0, Math.min(text.length, s.end));
  return { start: Math.min(a, b), end: Math.max(a, b) };
};

/** Wraps the selection in a marker (** for bold, _ for italic, ` for code); unwraps it when it is already wrapped. */
export function toggleWrap(text: string, sel: Sel, marker: string): Edit {
  const placeholder = marker === '`' ? 'code' : 'text';
  const s = clampSel(text, sel);
  const m = marker.length;
  if (s.start >= m && text.slice(s.start - m, s.start) === marker && text.slice(s.end, s.end + m) === marker) {
    return { text: text.slice(0, s.start - m) + text.slice(s.start, s.end) + text.slice(s.end + m), selection: { start: s.start - m, end: s.end - m } };
  }
  const inner = text.slice(s.start, s.end) || placeholder;
  return { text: text.slice(0, s.start) + marker + inner + marker + text.slice(s.end), selection: { start: s.start + m, end: s.start + m + inner.length } };
}

/** The [start, end) of the whole lines the selection touches. */
export function lineSpan(text: string, sel: Sel): Sel {
  const s = clampSel(text, sel);
  const start = text.lastIndexOf('\n', s.start - 1) + 1;
  const nl = text.indexOf('\n', s.end > s.start && text[s.end - 1] === '\n' ? s.end - 1 : s.end);
  return { start, end: nl < 0 ? text.length : nl };
}

function mapLines(text: string, sel: Sel, fn: (line: string, i: number) => string): Edit {
  const span = lineSpan(text, sel);
  const block = text.slice(span.start, span.end).split('\n').map(fn).join('\n');
  return { text: text.slice(0, span.start) + block + text.slice(span.end), selection: { start: span.start, end: span.start + block.length } };
}

/** Sets the touched lines to heading level 1 to 3, or back to plain text when they already are that level. */
export function toggleHeading(text: string, sel: Sel, level: 1 | 2 | 3): Edit {
  const mark = `${'#'.repeat(level)} `;
  const lines = text.slice(lineSpan(text, sel).start, lineSpan(text, sel).end).split('\n');
  const all = lines.every((l) => l.startsWith(mark));
  return mapLines(text, sel, (l) => {
    const bare = l.replace(/^#{1,6}\s+/, '');
    return all ? bare : mark + bare;
  });
}

/** Bulleted ("- ") or numbered ("1. ") list on the touched lines; toggles off when every line already is one. */
export function toggleList(text: string, sel: Sel, numbered: boolean): Edit {
  const re = numbered ? /^\d+\.\s/ : /^[-*]\s/;
  const lines = text.slice(lineSpan(text, sel).start, lineSpan(text, sel).end).split('\n');
  const all = lines.every((l) => re.test(l));
  return mapLines(text, sel, (l, i) => (all ? l.replace(re, '') : `${numbered ? `${i + 1}.` : '-'} ${l.replace(/^([-*]|\d+\.)\s/, '')}`));
}

/** A Markdown link around the selection. Only http(s) and mailto addresses are written; anything else is refused. */
export function insertLink(text: string, sel: Sel, url: string): Edit {
  const u = url.trim();
  if (!/^(https?:\/\/|mailto:)\S+$/i.test(u)) throw new Error('Use an address that starts with https://, http:// or mailto:.');
  const s = clampSel(text, sel);
  const label = text.slice(s.start, s.end) || 'link';
  const md = `[${label}](${u})`;
  return { text: text.slice(0, s.start) + md + text.slice(s.end), selection: { start: s.start + 1, end: s.start + 1 + label.length } };
}

/** Indents the touched lines by `unit` (two spaces by default), or removes one level with outdent. */
export function indentLines(text: string, sel: Sel, opts: { outdent?: boolean; unit?: string } = {}): Edit {
  const { outdent = false, unit = '  ' } = opts;
  return mapLines(text, sel, (l) => {
    if (!outdent) return unit + l;
    if (l.startsWith(unit)) return l.slice(unit.length);
    return l.startsWith('\t') ? l.slice(1) : l.replace(/^ +/, (m) => m.slice(Math.min(m.length, unit.length)));
  });
}

/** Every match of a plain (not regex) query; case-insensitive unless asked. */
export function findAll(text: string, query: string, matchCase = false): Sel[] {
  if (!query) return [];
  const hay = matchCase ? text : text.toLowerCase();
  const needle = matchCase ? query : query.toLowerCase();
  const out: Sel[] = [];
  for (let at = hay.indexOf(needle); at >= 0 && out.length < 5000; at = hay.indexOf(needle, at + needle.length)) {
    out.push({ start: at, end: at + needle.length });
  }
  return out;
}

export interface Replace { query: string; replacement: string; matchCase?: boolean }
export function replaceAll(text: string, { query, replacement, matchCase = false }: Replace): { text: string; count: number } {
  const hits = findAll(text, query, matchCase);
  if (!hits.length) return { text, count: 0 };
  let out = '';
  let last = 0;
  for (const h of hits) { out += text.slice(last, h.start) + replacement; last = h.end; }
  return { text: out + text.slice(last), count: hits.length };
}

/** Replaces only the match at `index` (the one shown as current). */
export function replaceOne(text: string, { query, replacement, matchCase = false }: Replace, index: number): string {
  const h = findAll(text, query, matchCase)[index];
  return h ? text.slice(0, h.start) + replacement + text.slice(h.end) : text;
}

/** The text offset where line `line` (1-based) starts; clamped to the last line. */
export function offsetOfLine(text: string, line: number): number {
  let at = 0;
  for (let i = 1; i < Math.max(1, Math.floor(line)); i += 1) {
    const nl = text.indexOf('\n', at);
    if (nl < 0) break;
    at = nl + 1;
  }
  return at;
}

/** 1-based line and column of an offset, for the status line. */
export function lineAndColumn(text: string, offset: number): { line: number; column: number } {
  const before = text.slice(0, Math.max(0, offset));
  const line = before.split('\n').length;
  return { line, column: offset - (before.lastIndexOf('\n') + 1) + 1 };
}

export function wordCount(text: string): number {
  return (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).length;
}

/** Minutes to read at about 220 words a minute, at least 1 for any text. */
export const readingMinutes = (text: string): number => (wordCount(text) ? Math.max(1, Math.round(wordCount(text) / 220)) : 0);
