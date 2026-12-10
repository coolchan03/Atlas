/**
 * Source decay on a draft: each web link in the draft is requested once, and the status it gets back says whether the citation still
 * holds. Only runs when the caller asks (the panel's button); nothing is fetched on its own. The verdict and the action come from
 * services/sourceDecay.ts; this only does the requests and keeps a failed request as "unknown", never "gone".
 */
import { sourceVerdict, decayAction, archiveLookupUrl, type SourceVerdict, type SourceAction } from '../services/sourceDecay';
import { isBlockedUrl } from '../services/tools/urlSafety';

export interface LinkRow {
  url: string;
  verdict: SourceVerdict;
  action: SourceAction;
  /** A place to look for an archived copy, for a link that is gone. */
  archive: string | null;
  /** Why the link was not requested, when it was not. */
  note?: string;
}

/** Every web link in the text, once each, in the order they appear. Trailing punctuation is not part of a link. */
export function linksIn(text: string): string[] {
  const found = text.match(/https?:\/\/[^\s<>"'()\]]+/gi) ?? [];
  return [...new Set(found.map((u) => u.replace(/[.,;:!?]+$/, '')))];
}

export async function checkDraftLinks(text: string, fetchFn: typeof fetch = fetch, timeoutMs = 10_000): Promise<LinkRow[]> {
  const rows: LinkRow[] = [];
  for (const url of linksIn(text)) rows.push(await checkLink(url, fetchFn, timeoutMs));
  return rows;
}

async function checkLink(url: string, fetchFn: typeof fetch, timeoutMs: number): Promise<LinkRow> {
  if (isBlockedUrl(url)) {
    return { url, verdict: 'unknown', action: 'retry-later', archive: null, note: 'Not requested: a local or private address.' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let status: number | null = null;
  let finalUrl: string | null = null;
  try {
    const res = await fetchFn(url, { method: 'GET', redirect: 'follow', signal: controller.signal });
    status = res.status;
    finalUrl = res.url || null;
  } catch {
    // A request that fails (offline, timeout) tells us nothing about the page: it stays unknown.
  } finally {
    clearTimeout(timer);
  }
  const verdict = sourceVerdict({ url, status, finalUrl });
  const action = decayAction(verdict);
  return { url, verdict, action, archive: action === 'find-archive' ? archiveLookupUrl(url) : null };
}
