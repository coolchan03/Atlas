/**
 * The opt-in link check for cited web pages. It asks each page for its status (a HEAD request, following redirects) and
 * turns the answer into a verdict with sourceDecay.ts. The check runs only when the person has switched it on; the fetch
 * is passed in, so tests fake only the network.
 */
import { decayAction, isWebUrl, sourceVerdict, type SourceAction, type SourceVerdict } from '../services/sourceDecay';
import { fetchWithDeadline } from '../utils/fetchWithDeadline';

export interface LinkStatus { status: number | null; finalUrl?: string | null }
export type LinkFetcher = (url: string) => Promise<LinkStatus>;

export interface LinkResult { url: string; verdict: SourceVerdict; action: SourceAction; finalUrl?: string | null }

/** The status of one page. A request that fails before a status comes back is reported as no status, not as gone. */
export const httpLinkFetcher: LinkFetcher = async (url) => {
  try {
    const res = await fetchWithDeadline(url, { method: 'HEAD', redirect: 'follow' }, { ms: 15_000 });
    return { status: res.status, finalUrl: res.url || null };
  } catch {
    return { status: null, finalUrl: null };
  }
};

/** Checks each link in turn. A link that is not a web address gets the verdict unknown and is not fetched. */
export async function checkSourceLinks(urls: readonly string[], fetchStatus: LinkFetcher): Promise<LinkResult[]> {
  const results: LinkResult[] = [];
  for (const url of urls) {
    const got = isWebUrl(url) ? await fetchStatus(url) : { status: null, finalUrl: null };
    const verdict = sourceVerdict({ url, status: got.status, finalUrl: got.finalUrl });
    results.push({ url, verdict, action: decayAction(verdict), finalUrl: got.finalUrl });
  }
  return results;
}

/** Plain words for a verdict, shown next to each link. */
export const VERDICT_TEXT: Record<SourceVerdict, string> = {
  ok: 'Still there',
  moved: 'Moved to a new address',
  gone: 'Gone (not found)',
  unknown: 'Could not check now',
};
