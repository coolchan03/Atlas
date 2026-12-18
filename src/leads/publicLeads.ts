/**
 * Business leads from public sources only: Reddit's public search listing and Craigslist search pages.
 * No login, no posting, no contact. This file builds the search addresses and reads the results into leads
 * with the source shown. Fetching happens in the caller, so the parts here stay pure and testable.
 */

export interface Lead {
  id: string;
  title: string;
  /** Where the post is, so the person can open it themselves. */
  url: string;
  /** Which public source it came from, shown next to the lead. */
  source: 'reddit' | 'craigslist';
  /** Where it was posted: a subreddit name, or a Craigslist area. */
  place: string;
  postedAt?: number;
}

export function redditSearchUrl(query: string): string {
  return `https://www.reddit.com/search.json?q=${encodeURIComponent(query)}&sort=new&limit=25`;
}

export function craigslistSearchUrl(area: string, query: string): string {
  return `https://${area}.craigslist.org/search/sss?query=${encodeURIComponent(query)}&sort=date`;
}

interface RedditChild { data?: { id?: string; title?: string; permalink?: string; subreddit?: string; created_utc?: number } }

/** Reads Reddit's listing JSON. Anything that is not a post is skipped, so a changed page never throws. */
export function leadsFromReddit(json: unknown): Lead[] {
  const children = (json as { data?: { children?: RedditChild[] } } | null)?.data?.children ?? [];
  const leads: Lead[] = [];
  for (const child of children) {
    const d = child?.data;
    if (!d?.id || !d.title || !d.permalink) continue;
    leads.push({
      id: `reddit-${d.id}`,
      title: d.title,
      url: `https://www.reddit.com${d.permalink}`,
      source: 'reddit',
      place: d.subreddit ? `r/${d.subreddit}` : 'Reddit',
      postedAt: d.created_utc ? d.created_utc * 1000 : undefined,
    });
  }
  return leads;
}

/** Reads Craigslist search results from its page markup. Rows without a title link are skipped. */
export function leadsFromCraigslist(html: string, area: string): Lead[] {
  const leads: Lead[] = [];
  const row = /<a[^>]+href="(https:\/\/[^"]+\/d\/[^"]+\.html)"[^>]*>([^<]+)<\/a>/g;
  let m: RegExpExecArray | null;
  while ((m = row.exec(html)) !== null) {
    const url = m[1];
    const title = m[2].trim();
    const id = url.split('/').pop()?.replace('.html', '') ?? url;
    if (!title) continue;
    leads.push({ id: `craigslist-${id}`, title, url, source: 'craigslist', place: area });
  }
  return leads;
}

/** Drops duplicates by id, keeps the first, and keeps the list in the order it was read. */
export function uniqueLeads(leads: Lead[]): Lead[] {
  const seen = new Set<string>();
  return leads.filter((l) => (seen.has(l.id) ? false : (seen.add(l.id), true)));
}
