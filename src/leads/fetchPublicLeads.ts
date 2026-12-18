/**
 * Fetches public search results for a query and turns them into leads. Only reads public pages: it never logs in,
 * never posts and never contacts anyone. A source that fails is skipped and reported, so one bad site does not hide the rest.
 */
import { craigslistSearchUrl, leadsFromCraigslist, leadsFromReddit, redditSearchUrl, uniqueLeads, type Lead } from './publicLeads';

export interface LeadSearch {
  leads: Lead[];
  /** Sources that could not be read, shown to the person. */
  failed: string[];
}

export async function fetchPublicLeads(query: string, craigslistArea: string): Promise<LeadSearch> {
  const failed: string[] = [];
  const found: Lead[] = [];
  const reddit = fetch(redditSearchUrl(query), { headers: { Accept: 'application/json' } })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((json) => found.push(...leadsFromReddit(json)))
    .catch(() => { failed.push('Reddit'); });
  const craigslist = fetch(craigslistSearchUrl(craigslistArea, query))
    .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
    .then((html) => found.push(...leadsFromCraigslist(html, craigslistArea)))
    .catch(() => { failed.push('Craigslist'); });
  await Promise.all([reddit, craigslist]);
  return { leads: uniqueLeads(found), failed };
}
