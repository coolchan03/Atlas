/**
 * Bounded HTML parsing for untrusted web and imported content. Before node-html-parser sees a string, a linear scan
 * checks its size, nesting depth, element count and tag size, and removes comments plus raw-text blocks that are never
 * useful for reading. This limits the parser and DOM walkers when a hostile page is deeply nested or very large.
 */
import { parse } from 'node-html-parser';

export const HTML_LIMIT_MESSAGE = 'This HTML page is too large or too deeply nested to read safely, so it was not opened.';
export interface HtmlLimits {
  maxChars?: number;
  maxDepth?: number;
  maxElements?: number;
  maxTagChars?: number;
}
export const DEFAULT_HTML_LIMITS: Readonly<Required<HtmlLimits>> = {
  maxChars: 2_000_000,
  maxDepth: 64,
  maxElements: 30_000,
  maxTagChars: 16_384,
};

/** A clear, bounded failure for hostile or oversized HTML. */
export class HtmlLimitError extends Error {
  constructor(message = HTML_LIMIT_MESSAGE) {
    super(message);
    this.name = 'HtmlLimitError';
  }
}

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr',
]);
/** Blocks removed before parsing: scripts and embeds cost time and never carry readable article text. */
const SKIP_CONTENT_TAGS = new Set(['script', 'style', 'noscript', 'template', 'svg', 'canvas', 'iframe', 'object', 'embed']);

function limitValue(limits: HtmlLimits, key: keyof Required<HtmlLimits>): number {
  const value = limits[key];
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : DEFAULT_HTML_LIMITS[key];
}

interface SpecialToken { next: number; text?: string }

/** Comments, doctypes, processing instructions and a stray '<' in text. Null when the '<' starts a real tag. */
function specialToken(html: string, start: number, maxTagChars: number): SpecialToken | null {
  if (html.startsWith('<!--', start)) {
    const end = html.indexOf('-->', start + 4);
    return { next: end < 0 ? html.length : end + 3 };
  }
  if (!/[a-zA-Z!/?]/.test(html[start + 1] ?? '')) return { next: start + 1, text: '<' };
  if (!html.startsWith('<!', start) && !html.startsWith('<?', start)) return null;
  const end = html.indexOf('>', start + 2);
  if (end < 0) return { next: html.length };
  if (end - start > maxTagChars) throw new HtmlLimitError('This HTML page has an unusually large tag, so it was not opened.');
  return { next: end + 1 };
}

/** Index of the next '>' that closes a tag, respecting quoted attributes. Returns -1 when no closing '>' exists. */
function tagEnd(html: string, start: number, maxTagChars: number): number {
  let quote = '';
  const endLimit = Math.min(html.length, start + maxTagChars + 1);
  for (let i = start + 1; i < endLimit; i += 1) {
    const ch = html[i];
    if (quote) {
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '>') return i;
  }
  if (html.length > endLimit) throw new HtmlLimitError('This HTML page has an unusually large tag, so it was not opened.');
  return -1;
}

function tagNameAt(raw: string): string | null {
  const match = /^<\s*([a-zA-Z][\w:-]*)/.exec(raw);
  return match ? match[1].toLowerCase() : null;
}

function closingTagIndex(html: string, tag: string, from: number): number {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`<\\/${escaped}\\s*>`, 'ig');
  pattern.lastIndex = from;
  const match = pattern.exec(html);
  if (!match) return -1;
  return match.index + match[0].length;
}

/**
 * Checks the HTML limits and returns a cleaned string with comments and code/embed blocks removed.
 * Throws HtmlLimitError when the input is too large, too deeply nested, has too many elements or has a giant tag.
 */
export function sanitizeBoundedHtml(html: string, limits: HtmlLimits = {}): string {
  if (typeof html !== 'string') throw new TypeError('HTML input must be text.');
  const maxChars = limitValue(limits, 'maxChars');
  const maxDepth = limitValue(limits, 'maxDepth');
  const maxElements = limitValue(limits, 'maxElements');
  const maxTagChars = limitValue(limits, 'maxTagChars');
  if (html.length > maxChars) throw new HtmlLimitError(HTML_LIMIT_MESSAGE);

  const out: string[] = [];
  const stack: string[] = [];
  let elements = 0;
  let i = 0;
  while (i < html.length) {
    const next = html.indexOf('<', i);
    if (next < 0) {
      out.push(html.slice(i));
      break;
    }
    if (next > i) out.push(html.slice(i, next));
    i = next;
    const special = specialToken(html, i, maxTagChars);
    if (special) {
      if (special.text) out.push(special.text);
      i = special.next;
      continue;
    }
    const end = tagEnd(html, i, maxTagChars);
    if (end < 0) {
      // A stray '<' with no tag close is ordinary text, not a tag.
      out.push(html.slice(i));
      break;
    }
    const raw = html.slice(i, end + 1);
    i = end + 1;
    const closing = raw.startsWith('</');
    const closeName = /^<\/\s*([a-zA-Z][\w:-]*)/.exec(raw)?.[1];
    const name = (closing ? closeName : tagNameAt(raw))?.toLowerCase();
    if (!name) {
      out.push(raw);
      continue;
    }
    if (closing) {
      const at = stack.lastIndexOf(name);
      if (at >= 0) stack.length = at;
      out.push(raw);
      continue;
    }
    elements += 1;
    if (elements > maxElements) throw new HtmlLimitError(HTML_LIMIT_MESSAGE);
    if (SKIP_CONTENT_TAGS.has(name)) {
      const afterClose = closingTagIndex(html, name, i);
      i = afterClose < 0 ? html.length : afterClose;
      continue;
    }
    out.push(raw);
    const selfClosing = /\/\s*>$/.test(raw) || VOID_TAGS.has(name);
    if (!selfClosing) {
      stack.push(name);
      if (stack.length > maxDepth) throw new HtmlLimitError(HTML_LIMIT_MESSAGE);
    }
  }
  return out.join('');
}

export interface BoundedParseOptions {
  parse?: Parameters<typeof parse>[1];
  limits?: HtmlLimits;
}

/** Parses untrusted HTML after applying the size, depth, element and tag limits. */
export function parseBoundedHtml(html: string, options: BoundedParseOptions = {}): ReturnType<typeof parse> {
  const cleaned = sanitizeBoundedHtml(html, options.limits);
  return parse(cleaned, options.parse);
}

/** Reads a response as text with a hard character ceiling. Uses the stream when the runtime provides one. */
export async function readResponseTextCapped(
  response: { text?: () => Promise<string>; body?: unknown; headers?: { get?: (name: string) => string | null } },
  maxChars = DEFAULT_HTML_LIMITS.maxChars,
): Promise<string> {
  const ceiling = Math.max(1, Math.floor(maxChars));
  const declared = Number(response.headers?.get?.('content-length'));
  if (Number.isFinite(declared) && declared > ceiling * 2) throw new HtmlLimitError(HTML_LIMIT_MESSAGE);
  const body = response.body as {
    getReader?: () => { read: () => Promise<{ done: boolean; value?: Uint8Array }>; cancel?: () => Promise<void> };
  } | null | undefined;
  if (body && typeof body.getReader === 'function' && typeof TextDecoder !== 'undefined') {
    const reader = body.getReader();
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        const value = part.value ?? new Uint8Array(0);
        bytes += value.byteLength;
        if (bytes > ceiling * 2) {
          await reader.cancel?.().catch(() => undefined);
          throw new HtmlLimitError(HTML_LIMIT_MESSAGE);
        }
        chunks.push(value);
      }
    } finally {
      (reader as { releaseLock?: () => void }).releaseLock?.();
    }
    const merged = new Uint8Array(bytes);
    let offset = 0;
    for (const chunk of chunks) { merged.set(chunk, offset); offset += chunk.byteLength; }
    const text = new TextDecoder().decode(merged);
    if (text.length > ceiling) throw new HtmlLimitError(HTML_LIMIT_MESSAGE);
    return text;
  }
  if (typeof response.text !== 'function') throw new HtmlLimitError(HTML_LIMIT_MESSAGE);
  const text = await response.text();
  if (text.length > ceiling) throw new HtmlLimitError(HTML_LIMIT_MESSAGE);
  return text;
}
