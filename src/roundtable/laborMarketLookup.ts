/**
 * Opt-in live labor-market lookup for Resume Roast (audit F17). It runs only when the person switches it on and
 * presses the button. It sends the role, location, seniority and industry to the web search provider, fetches only
 * official or employer pages, and keeps an entry only when the page carries a real date that is not in the future.
 * Failures stay visible and are never turned into evidence.
 */
import { braveSearch } from '../services/tools/braveSearch';
import { searchWeb, type WebResult } from '../services/tools/webSearchProviders';
import { readResponseTextCapped } from '../utils/boundedHtml';
import { validateLaborMarketEvidence, type LaborMarketEvidence } from './resumeRoast';
import { buildLaborMarketQueries, classifyLaborMarketSource, hostOf, parseDatedSourcePage } from './laborMarketSources';

export interface LaborMarketLookupRequest {
  posting: string;
  location: string;
  roleLevel: string;
  industry: string;
  employerUrl: string;
  /** Must be true. The lookup sends nothing when this is false. */
  consent: boolean;
  now?: number;
}

export interface LaborMarketLookupDeps {
  search?: (query: string) => Promise<WebResult[]>;
  fetchText?: (url: string) => Promise<string>;
}

export interface LaborMarketLookupResult {
  evidence: LaborMarketEvidence[];
  /** Calendar day of this lookup in YYYY-MM-DD form. */
  checkedAt: string;
  queries: string[];
  failures: string[];
}

const MAX_CANDIDATES = 8;
const MAX_EVIDENCE = 5;
const MAX_FAILURES = 6;
const PAGE_MAX_CHARS = 1_500_000;
const PAGE_TIMEOUT_MS = 10_000;
const UNKNOWN_RESULT = 'Live lookup is off. Turn on "Find live sources" to send your role, location, seniority and industry to the web search provider.';
const ADD_POSTING_FIRST = 'Paste the target job posting first so the lookup knows the role.';
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';

const isoDay = (now: number): string => new Date(now).toISOString().slice(0, 10);
const errorText = (error: unknown): string => String((error as { message?: string } | null)?.message ?? error).replace(/\s+/g, ' ').slice(0, 120);
const clipNote = (text: string): string => (text.length > 320 ? `${text.slice(0, 317).trimEnd()}...` : text);

async function defaultSearch(query: string): Promise<WebResult[]> {
  const response = await searchWeb(query, braveSearch);
  return response.results;
}

async function defaultFetchText(url: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PAGE_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'text/html,application/xhtml+xml', 'User-Agent': UA },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await readResponseTextCapped(response, PAGE_MAX_CHARS);
  } finally {
    clearTimeout(timer);
  }
}

/** Official and employer links from search results, without duplicates, capped for fetching. */
function acceptedLinks(results: WebResult[], employerUrl: string): string[] {
  const links: string[] = [];
  const seen = new Set<string>();
  for (const result of Array.isArray(results) ? results : []) {
    const url = (result?.url ?? '').trim();
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const credibility = classifyLaborMarketSource(url, employerUrl);
    if (credibility === 'official' || credibility === 'employer') links.push(url);
  }
  return links;
}

async function collectLinks(
  queries: string[],
  options: { employerUrl: string; search: (query: string) => Promise<WebResult[]>; failures: string[] },
): Promise<string[]> {
  const links: string[] = [];
  for (const query of queries) {
    try {
      for (const link of acceptedLinks(await options.search(query), options.employerUrl)) {
        if (links.length < MAX_CANDIDATES && !links.includes(link)) links.push(link);
      }
    } catch (error) {
      options.failures.push(`Search failed: ${errorText(error)}`);
    }
  }
  return links;
}

/**
 * Runs the opt-in lookup. Without consent, or without a posting, it returns before any search or fetch call.
 * Network and parse errors become visible failure lines; only valid dated evidence is returned.
 */
export async function lookupLaborMarketSources(
  request: LaborMarketLookupRequest,
  deps: LaborMarketLookupDeps = {},
): Promise<LaborMarketLookupResult> {
  const now = request.now ?? Date.now();
  const checkedAt = isoDay(now);
  if (!request.consent) return { evidence: [], checkedAt, queries: [], failures: [UNKNOWN_RESULT] };
  const posting = (request.posting ?? '').trim();
  if (posting.length < 10) return { evidence: [], checkedAt, queries: [], failures: [ADD_POSTING_FIRST] };
  const queries = buildLaborMarketQueries({
    posting, location: request.location, roleLevel: request.roleLevel, industry: request.industry, employerUrl: request.employerUrl,
  });
  const failures: string[] = [];
  const search = deps.search ?? defaultSearch;
  const fetchText = deps.fetchText ?? defaultFetchText;
  const links = await collectLinks(queries, { employerUrl: request.employerUrl, search, failures });
  const evidence: LaborMarketEvidence[] = [];
  const seen = new Set<string>();
  for (const url of links) {
    if (evidence.length >= MAX_EVIDENCE) break;
    const host = hostOf(url) || 'page';
    try {
      const html = await fetchText(url);
      const entry = parseDatedSourcePage(html, { url, employerUrl: request.employerUrl, now });
      if (!entry) {
        failures.push(`${host}: no real date on or before today was found on the page.`);
        continue;
      }
      if (seen.has(entry.url) || validateLaborMarketEvidence(entry, now).length) {
        failures.push(`${host}: the page date or source did not pass the checks.`);
        continue;
      }
      seen.add(entry.url);
      evidence.push({ ...entry, note: clipNote(`${entry.note} Live check ${checkedAt}.`) });
    } catch (error) {
      failures.push(`${host}: ${errorText(error)}`);
    }
  }
  return { evidence, checkedAt, queries, failures: failures.slice(0, MAX_FAILURES) };
}
