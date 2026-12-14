/**
 * Reading and writing a PDF page's drawing instructions (its content stream), so words can be taken out of the file itself
 * rather than covered. The stream is read as Latin-1 text, one character per byte, so every byte survives a round trip, and each
 * token keeps where it starts and ends so only the changed instructions are rewritten.
 */
import { decodePDFRawStream, PDFArray, PDFName, PDFRawStream, PDFStream, type PDFDocument, type PDFPage } from 'pdf-lib';

export type Token =
  | { t: 'num'; v: number; s: number; e: number }
  | { t: 'name'; v: string; s: number; e: number }
  | { t: 'str'; bytes: number[]; s: number; e: number }
  | { t: 'arr'; items: Token[]; s: number; e: number }
  | { t: 'dict'; s: number; e: number }
  | { t: 'op'; v: string; s: number; e: number };

const WHITE = new Set([0, 9, 10, 12, 13, 32]);
const DELIM = new Set('()<>[]{}/%'.split('').map((c) => c.charCodeAt(0)));
const isWhite = (c: number): boolean => WHITE.has(c);
const isRegular = (c: number): boolean => !WHITE.has(c) && !DELIM.has(c);
const ESCAPES: Record<string, number> = { n: 10, r: 13, t: 9, b: 8, f: 12, '(': 40, ')': 41, '\\': 92 };

/** A literal string (...) starting at i: its bytes and where it ends. */
function literal(src: string, i: number): { bytes: number[]; end: number } {
  const bytes: number[] = [];
  let depth = 1;
  let j = i + 1;
  while (j < src.length && depth > 0) {
    const ch = src[j];
    if (ch === '\\') {
      const after = src[j + 1] ?? '';
      if (after in ESCAPES) { bytes.push(ESCAPES[after]); j += 2; continue; }
      if (/[0-7]/.test(after)) {
        const oct = /^[0-7]{1,3}/.exec(src.slice(j + 1, j + 4))?.[0] ?? '0';
        bytes.push(parseInt(oct, 8) % 256);
        j += 1 + oct.length;
        continue;
      }
      if (after === '\r') { j += src[j + 2] === '\n' ? 3 : 2; continue; }
      if (after === '\n') { j += 2; continue; }
      j += 1;
      continue;
    }
    if (ch === '(') depth += 1;
    if (ch === ')') { depth -= 1; if (depth === 0) break; }
    bytes.push(src.charCodeAt(j));
    j += 1;
  }
  return { bytes, end: j + 1 };
}

/** A hex string <...> starting at i. */
function hex(src: string, i: number): { bytes: number[]; end: number } {
  const close = src.indexOf('>', i);
  const end = close < 0 ? src.length : close;
  let digits = src.slice(i + 1, end).replace(/[^0-9a-fA-F]/g, '');
  if (digits.length % 2) digits += '0';
  const bytes: number[] = [];
  for (let k = 0; k < digits.length; k += 2) bytes.push(parseInt(digits.slice(k, k + 2), 16));
  return { bytes, end: end + 1 };
}

/** Past an inline picture (BI ... ID <binary> EI), whose bytes must not be read as instructions. */
function skipInlineImage(src: string, from: number): number {
  const id = src.indexOf('ID', from);
  if (id < 0) return src.length;
  let j = id + 3;
  while (j < src.length) {
    const ei = src.indexOf('EI', j);
    if (ei < 0) return src.length;
    const before = src.charCodeAt(ei - 1);
    const after = src.charCodeAt(ei + 2);
    if (isWhite(before) && (Number.isNaN(after) || isWhite(after))) return ei + 2;
    j = ei + 2;
  }
  return src.length;
}

interface Cursor { src: string; i: number }

function word(cur: Cursor): string {
  const start = cur.i;
  while (cur.i < cur.src.length && isRegular(cur.src.charCodeAt(cur.i))) cur.i += 1;
  return cur.src.slice(start, cur.i);
}

/** The next token, or null at the end. Arrays and dictionaries come back whole. */
function next(cur: Cursor): Token | null {
  const { src } = cur;
  while (cur.i < src.length) {
    const c = src.charCodeAt(cur.i);
    if (isWhite(c)) { cur.i += 1; continue; }
    if (src[cur.i] === '%') { while (cur.i < src.length && src[cur.i] !== '\n' && src[cur.i] !== '\r') cur.i += 1; continue; }
    break;
  }
  if (cur.i >= src.length) return null;
  return opening(cur) ?? plain(cur);
}

/** A token that starts with a delimiter: a string, array, dictionary or name. */
function opening(cur: Cursor): Token | null {
  const { src } = cur;
  const s = cur.i;
  const ch = src[s];
  if (ch === '(') { const r = literal(src, s); cur.i = r.end; return { t: 'str', bytes: r.bytes, s, e: r.end }; }
  if (ch === '<' && src[s + 1] === '<') return dict(cur);
  if (ch === '<') { const r = hex(src, s); cur.i = r.end; return { t: 'str', bytes: r.bytes, s, e: r.end }; }
  if (ch === '[') return array(cur);
  if (ch === '/') { cur.i += 1; return { t: 'name', v: word(cur), s, e: cur.i }; }
  if (']>){}'.includes(ch)) { cur.i += 1; return { t: 'op', v: ch, s, e: cur.i }; }
  return null;
}

/** A number or an instruction. */
function plain(cur: Cursor): Token {
  const { src } = cur;
  const s = cur.i;
  const w = word(cur);
  if (!w) { cur.i += 1; return { t: 'op', v: src[s], s, e: cur.i }; }
  if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) return { t: 'num', v: Number(w), s, e: cur.i };
  if (w === 'BI') { cur.i = skipInlineImage(src, cur.i); return { t: 'op', v: 'BI', s, e: cur.i }; }
  return { t: 'op', v: w, s, e: cur.i };
}

function array(cur: Cursor): Token {
  const s = cur.i;
  cur.i += 1;
  const items: Token[] = [];
  for (;;) {
    const before = cur.i;
    const tok = next(cur);
    if (!tok || (tok.t === 'op' && tok.v === ']')) break;
    items.push(tok);
    if (cur.i === before) break;
  }
  return { t: 'arr', items, s, e: cur.i };
}

function dict(cur: Cursor): Token {
  const s = cur.i;
  cur.i += 2;
  let depth = 1;
  while (cur.i < cur.src.length && depth > 0) {
    if (cur.src.startsWith('<<', cur.i)) { depth += 1; cur.i += 2; continue; }
    if (cur.src.startsWith('>>', cur.i)) { depth -= 1; cur.i += 2; continue; }
    if (cur.src[cur.i] === '(') { cur.i = literal(cur.src, cur.i).end; continue; }
    cur.i += 1;
  }
  return { t: 'dict', s, e: cur.i };
}

/** Every token of a content stream, in order. */
export function tokenize(src: string): Token[] {
  const cur: Cursor = { src, i: 0 };
  const out: Token[] = [];
  for (;;) {
    const tok = next(cur);
    if (!tok) return out;
    out.push(tok);
  }
}

export const latin1 = (bytes: Uint8Array): string => {
  let out = '';
  for (let i = 0; i < bytes.length; i += 8192) out += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return out;
};
export const toBytes = (text: string): Uint8Array => Uint8Array.from(text, (c) => c.charCodeAt(0) % 256);

/** The bytes of a stream, unpacked. */
export function streamBytes(stream: PDFStream): Uint8Array {
  const own = (stream as unknown as { getUnencodedContents?: () => Uint8Array }).getUnencodedContents;
  if (own) return own.call(stream);
  if (stream instanceof PDFRawStream) return decodePDFRawStream(stream).decode();
  return stream.getContents();
}

/** A page's drawing instructions as one text, joining its streams the way a reader does. */
export function readPageContent(doc: PDFDocument, page: PDFPage): string {
  const contents = page.node.get(PDFName.of('Contents'));
  if (!contents) return '';
  const resolved = doc.context.lookup(contents);
  const parts = resolved instanceof PDFArray ? resolved.asArray().map((r) => doc.context.lookup(r)) : [resolved];
  return parts.filter((p): p is PDFStream => p instanceof PDFStream).map((p) => latin1(streamBytes(p))).join('\n');
}

/** Puts new drawing instructions on the page as one packed stream. */
export function writePageContent(doc: PDFDocument, page: PDFPage, src: string): void {
  const ref = doc.context.register(doc.context.flateStream(toBytes(src)));
  page.node.set(PDFName.of('Contents'), ref);
}
