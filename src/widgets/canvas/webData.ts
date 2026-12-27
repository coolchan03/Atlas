/**
 * wg(url, mode, ...): a value from a web page, feed or API, for widgets that show a price, a headline or a count. Only https
 * addresses written into the design are read (never one built from other values), at most six per design, 200 KB each, kept for
 * fifteen minutes. The answer is only text: nothing a page sends is run.
 */
import { FormulaError, type Value } from './values';
import type { WebBodies } from './canvasTypes';
export type { WebBodies } from './canvasTypes';

export const MAX_URLS = 6;
const MAX_BYTES = 200_000;
const CACHE_MS = 15 * 60 * 1000;
const cache = new Map<string, { at: number; body: string }>();


export const webUrlOk = (url: string): boolean => /^https:\/\/[^\s/$.?#][^\s]*$/i.test(url) && url.length <= 500;

export async function fetchPages(urls: string[]): Promise<WebBodies> {
  const out: WebBodies = {};
  await Promise.all(urls.slice(0, MAX_URLS).map(async (url) => {
    const hit = cache.get(url);
    if (hit && Date.now() - hit.at < CACHE_MS) { out[url] = { body: hit.body }; return; }
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 10_000);
    try {
      const r = await fetch(url, { signal: abort.signal, headers: { Accept: 'application/json, application/rss+xml, text/*' } });
      if (!r.ok) { out[url] = hit ? { body: hit.body } : { error: `the page answered ${r.status}` }; return; }
      const body = (await r.text()).slice(0, MAX_BYTES);
      cache.set(url, { at: Date.now(), body });
      out[url] = { body };
    } catch {
      out[url] = hit ? { body: hit.body } : { error: 'the page could not be read' };
    } finally {
      clearTimeout(timer);
    }
  }));
  return out;
}

const decode = (s: string): string => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

/** Page text without tags, scripts and styles. */
export function pageText(html: string): string {
  return decode(html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

/** A value from JSON by a dotted path, with numbers for list items: data.items.0.title. */
export function jsonPath(body: string, path: string): Value {
  let node: unknown;
  try { node = JSON.parse(body); } catch { throw new FormulaError('the page is not JSON'); }
  for (const part of path.split('.').filter(Boolean)) {
    if (node === null || typeof node !== 'object') return '';
    node = (node as Record<string, unknown>)[part];
  }
  if (typeof node === 'number' || typeof node === 'string') return node;
  if (typeof node === 'boolean') return node ? 1 : 0;
  return node === undefined || node === null ? '' : JSON.stringify(node).slice(0, 500);
}

/** A field of the nth item of an RSS or Atom feed: title, link, desc or date. Item 0 is the newest; -1 gives the feed's own title. */
export function feedItem(body: string, index: number, field: string): string {
  if (index < 0) return decode((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(body)?.[1] ?? '').trim());
  const items = body.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi) ?? [];
  const item = items[Math.round(index)];
  if (!item) return '';
  const tag = ({ title: 'title', link: 'link', desc: 'description|summary|content', date: 'pubDate|updated|published' } as Record<string, string>)[field];
  if (!tag) throw new FormulaError('a feed item has title, link, desc or date');
  const m = new RegExp(`<(${tag})[^>]*?(?:href="([^"]*)")?[^>]*>([\\s\\S]*?)</\\1>|<(${tag})[^>]*?href="([^"]*)"[^>]*/>`, 'i').exec(item);
  const raw = m ? (m[3]?.trim() || m[2] || m[5] || '') : '';
  return field === 'desc' ? pageText(decode(raw)).slice(0, 500) : decode(raw).trim();
}

/** The first text matched by an XML tag name, or the nth with an index. */
export function xmlTag(body: string, tag: string, index = 0): string {
  if (!/^[A-Za-z_][\w:.-]*$/.test(tag)) throw new FormulaError('xml takes a tag name');
  const all = body.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'gi')) ?? [];
  const one = all[Math.round(index)];
  return one ? decode(one.replace(/^<[^>]+>|<\/[^>]+>$/g, '')).trim() : '';
}

/** wg's answer for one page. Modes: text (whole text, or a regex's first group), json (path), rss (index, field), xml (tag, index). */
export function webValue(body: string, mode: string, [a, b]: Array<Value | undefined> = []): Value {
  switch (mode || 'text') {
    case 'text': {
      const t = pageText(body);
      if (a === undefined || a === '') return t.slice(0, 500);
      if (String(a).length > 200) throw new FormulaError('a pattern may be at most 200 letters');
      let re: RegExp;
      try { re = new RegExp(String(a), 'i'); } catch { throw new FormulaError('the pattern is not a valid regex'); }
      const m = re.exec(t);
      return m ? (m[1] ?? m[0]) : '';
    }
    case 'json': return jsonPath(body, String(a ?? ''));
    case 'rss': return feedItem(body, Number(a ?? 0), String(b ?? 'title'));
    case 'xml': return xmlTag(body, String(a ?? ''), Number(b ?? 0));
    case 'raw': return body.slice(0, 500);
    default: throw new FormulaError('wg takes text, json, rss, xml or raw');
  }
}
