/**
 * Source decay check: what to do with a cited web page after the caller has fetched it. The fetch itself is not here; this takes the
 * status it got and says whether the citation still holds. A network failure is "unknown", not "gone", so a flaky connection never
 * flags a claim. Only http and https links are checked; anything else is refused. Pure.
 */

export interface SourceCheck {
  url: string;
  /** HTTP status of the fetch, or null when the request failed before a status came back. */
  status: number | null;
  /** The address the fetch ended on, after redirects. */
  finalUrl?: string | null;
}

export type SourceVerdict = 'ok' | 'moved' | 'gone' | 'unknown';
export type SourceAction = 'none' | 'update-link' | 'find-archive' | 'retry-later';

const WEB_URL = /^https?:\/\/[^\s/]+/i;

export const isWebUrl = (url: string): boolean => WEB_URL.test(url.trim());

/** The address without its fragment or trailing slash, for comparing two links. */
export function sameAddress(a: string, b: string): boolean {
  const strip = (u: string) => u.trim().replace(/#.*$/, '').replace(/\/+$/, '');
  return strip(a) === strip(b);
}

export function sourceVerdict(c: SourceCheck): SourceVerdict {
  if (!isWebUrl(c.url) || c.status === null) return 'unknown';
  if (c.status === 404 || c.status === 410) return 'gone';
  if (c.status >= 200 && c.status < 300) {
    return c.finalUrl && !sameAddress(c.finalUrl, c.url) ? 'moved' : 'ok';
  }
  if (c.status >= 300 && c.status < 400 && c.finalUrl && !sameAddress(c.finalUrl, c.url)) return 'moved';
  return 'unknown';
}

export function decayAction(verdict: SourceVerdict): SourceAction {
  switch (verdict) {
    case 'ok': return 'none';
    case 'moved': return 'update-link';
    case 'gone': return 'find-archive';
    default: return 'retry-later';
  }
}

/** Where to look for an archived copy of a gone page. Null for anything that is not a web link. */
export function archiveLookupUrl(url: string): string | null {
  return isWebUrl(url) ? `https://web.archive.org/web/2/${url.trim()}` : null;
}
