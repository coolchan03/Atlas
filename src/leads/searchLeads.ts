/**
 * Searches the public web for business leads or job leads. Only public pages and public listings are read:
 * it never logs in, never posts and never contacts anyone. A source that fails is skipped and reported.
 */
import {
  craigslistSearchUrl, hackerNewsSearchUrl, leadsFromCraigslist, leadsFromHackerNews, leadsFromPublicMeetingResults,
  leadsFromReddit, leadsFromRemotive, leadsFromWebResults, redditSearchUrl, remotiveSearchUrl, uniqueLeads, type Lead,
} from './publicLeads';
import { searchWeb } from '../services/tools/webSearchProviders';
import { braveSearch } from '../services/tools/braveSearch';
import { fetchWithDeadline } from '../utils/fetchWithDeadline';

export type LeadKind = 'clients' | 'jobs';

export interface WebSearchHit { title: string; snippet: string; url?: string }
export type WebSearcher = (query: string) => Promise<WebSearchHit[]>;

export interface LeadSearch {
  leads: Lead[];
  /** Sources that could not be read, shown to the person. */
  failed: string[];
}

export interface OnlineLeadSearchOptions {
  query: string;
  kind?: LeadKind;
  area?: string;
  webSearch?: WebSearcher;
  includeSocial?: boolean;
}

const JSON_HEADERS = { Accept: 'application/json' };
const browsers = ['Facebook', 'Reddit', 'LinkedIn', 'Nextdoor', 'X'];
const jobSites = ['Facebook', 'LinkedIn', 'Indeed', 'Reddit', 'X'];

/** The app's own web search (built-in metasearch, DuckDuckGo, Brave or the person's chosen provider). */
export const defaultWebSearcher: WebSearcher = async (query) => (await searchWeb(query, braveSearch)).results;

async function readJson(url: string): Promise<unknown> {
  const r = await fetchWithDeadline(url, { headers: JSON_HEADERS }, { ms: 15_000 });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

async function readText(url: string): Promise<string> {
  const r = await fetchWithDeadline(url, {}, { ms: 15_000 });
  if (!r.ok) throw new Error(String(r.status));
  return r.text();
}

/** Runs one source, adding its leads and noting a failure without stopping the others. */
async function collect(name: string, job: () => Promise<Lead[]>, out: { found: Lead[]; failed: string[] }): Promise<void> {
  try {
    out.found.push(...(await job()));
  } catch {
    out.failed.push(name);
  }
}

/** Public search queries for social sites. The results are filtered to known public social and job sites. */
export function socialQueries(query: string, kind: LeadKind): Array<{ text: string; platforms: readonly string[] }> {
  const q = query.trim();
  if (kind === 'jobs') {
    return [
      { text: `${q} jobs site:facebook.com`, platforms: jobSites },
      { text: `${q} jobs site:linkedin.com`, platforms: jobSites },
      { text: `${q} jobs site:indeed.com`, platforms: jobSites },
    ];
  }
  return [
    { text: `${q} site:facebook.com`, platforms: browsers },
    { text: `${q} "looking for" site:linkedin.com`, platforms: browsers },
  ];
}

async function socialLeads(query: string, kind: LeadKind, opts: { searcher: WebSearcher; found: Lead[]; failed: string[] }): Promise<void> {
  const groups = socialQueries(query, kind);
  const outcomes = await Promise.all(groups.map(async (g) => {
    try {
      return { results: await opts.searcher(g.text), platforms: g.platforms, ok: true };
    } catch {
      return { results: [] as WebSearchHit[], platforms: g.platforms, ok: false };
    }
  }));
  let anyOk = false;
  for (const out of outcomes) {
    if (out.ok) anyOk = true;
    opts.found.push(...leadsFromWebResults(out.results, out.platforms));
  }
  if (!anyOk) opts.failed.push('Web search (Facebook, LinkedIn)');
}

/** Public search query for government and civic meeting pages that publish minutes, agendas and public notices. */
export function publicMeetingQueries(query: string): string[] {
  return [`${query.trim()} ("meeting minutes" OR agenda OR "public notice" OR "request for proposals")`];
}

/**
 * Searches Reddit, Hacker News, Craigslist (when an area is given), Remotive for job leads, public
 * search results from social sites such as Facebook and LinkedIn, and public meeting minutes and notices
 * for client leads. Never logs in or sends anything.
 */
export async function fetchLeadsOnline(opts: OnlineLeadSearchOptions): Promise<LeadSearch> {
  const query = opts.query.trim();
  if (!query) return { leads: [], failed: [] };
  const kind = opts.kind ?? 'clients';
  const area = opts.area?.trim() ?? '';
  const out = { found: [] as Lead[], failed: [] as string[] };
  const jobs: Array<Promise<void>> = [
    collect('Reddit', () => readJson(redditSearchUrl(query)).then(leadsFromReddit), out),
    collect('Hacker News', () => readJson(hackerNewsSearchUrl(query)).then(leadsFromHackerNews), out),
  ];
  if (area) jobs.push(collect('Craigslist', () => readText(craigslistSearchUrl(area, query)).then((html) => leadsFromCraigslist(html, area)), out));
  if (kind === 'jobs') jobs.push(collect('Remotive', () => readJson(remotiveSearchUrl(query)).then(leadsFromRemotive), out));
  if (opts.includeSocial !== false) {
    const searcher = opts.webSearch ?? defaultWebSearcher;
    jobs.push(socialLeads(query, kind, { searcher, found: out.found, failed: out.failed }));
    if (kind === 'clients') {
      jobs.push((async () => {
        try {
          const results = await searcher(publicMeetingQueries(query)[0]);
          out.found.push(...leadsFromPublicMeetingResults(results));
        } catch {
          out.failed.push('Web search (public meeting minutes)');
        }
      })());
    }
  }
  await Promise.all(jobs);
  return { leads: uniqueLeads(out.found), failed: out.failed };
}

/** Old two-source search kept for callers that only want Reddit and Craigslist. */
export async function fetchPublicLeads(query: string, craigslistArea: string): Promise<LeadSearch> {
  const out = { found: [] as Lead[], failed: [] as string[] };
  await Promise.all([
    collect('Reddit', () => readJson(redditSearchUrl(query)).then(leadsFromReddit), out),
    collect('Craigslist', () => readText(craigslistSearchUrl(craigslistArea, query)).then((html) => leadsFromCraigslist(html, craigslistArea)), out),
  ]);
  return { leads: uniqueLeads(out.found), failed: out.failed };
}
