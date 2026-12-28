/**
 * Employer research before writing an application (audit handoff Part 2, section 2).
 *
 * Uses injected search and page readers (no network in tests). Every fact records its source URL, retrieval
 * date and the exact supporting passage, and is labelled as an employer claim, third-party report or inference.
 * The brief has three job priorities, the sources behind them, and a candidate experience only when the person
 * supplied a confirmed one (never invented). Private résumé or story text is never put into a query.
 */
import { assertNoPrivateText } from './search';
import { canonicalizeUrl, normalizeEmployer } from './sources';
import type {
  EmployerBrief, EmployerIdentity, ResearchFact, ResearchSource, WebSearchHit,
} from './searchTypes';
import type { EmployerResearchDeps, EmployerResearchInput, FetchedPage, ResearchQuerySpec } from './researchTypes';
import {
  buildPriorities, factsFromPage, inferredInterviewTopics, missingTopicUnknowns, sentences,
} from './researchBrief';

export { briefAsPromptContext, briefMarkdown } from './researchBrief';
export type { EmployerResearchDeps, EmployerResearchInput, FetchedPage, ResearchQuerySpec } from './researchTypes';

const clean = (value: string): string => String(value ?? '').replace(/\s+/g, ' ').trim();
const slugOf = (value: string): string => normalizeEmployer(value).replace(/\s+/g, '');

const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
};

/** Queries for one employer. They use only the employer, job title and location, never private text. */
export function buildEmployerQueries(input: EmployerResearchInput): ResearchQuerySpec[] {
  const employer = clean(input.employer);
  const place = clean(input.location ?? '');
  const title = clean(input.title);
  const where = place ? ` "${place}"` : '';
  const department = title ? `${employer} ${title} department` : `${employer} department`;
  return [
    { id: 'q-official', purpose: 'official-site', text: `"${employer}"${where} official site` },
    { id: 'q-careers', purpose: 'careers', text: `"${employer}"${where} careers` },
    { id: 'q-services', purpose: 'services', text: `"${employer}" services "what we do"` },
    { id: 'q-business', purpose: 'business-model', text: `"${employer}" business model` },
    { id: 'q-department', purpose: 'department', text: `"${department}"` },
    { id: 'q-values', purpose: 'values', text: `"${employer}" mission values culture` },
    { id: 'q-recent', purpose: 'recent', text: `"${employer}" news recent developments` },
    { id: 'q-industry', purpose: 'industry', text: `"${employer}" industry challenges` },
    { id: 'q-financial', purpose: 'financial', text: `"${employer}" annual report revenue` },
    { id: 'q-interview', purpose: 'interview', text: title ? `"${employer}" "${title}" interview` : `"${employer}" interview` },
  ];
}

function officialDomainClean(input: EmployerResearchInput): string {
  return clean(input.officialDomain ?? '').toLowerCase().replace(/^www\./, '').replace(/^https?:\/\//, '').replace(/\/.*$/, '');
}

function domainMatchesEmployer(url: string, employer: string, officialDomain?: string): boolean {
  const host = hostOf(url);
  if (!host) return false;
  const wanted = officialDomainClean({ employer, title: '', officialDomain });
  if (wanted && (host === wanted || host.endsWith(`.${wanted}`))) return true;
  const slug = slugOf(employer);
  return slug.length >= 4 && host.replace(/[^a-z0-9]/g, '').includes(slug);
}

const pageIsCareers = (page: FetchedPage): boolean => /careers?|jobs?|employment|work-with-us/i.test(`${page.url} ${page.title ?? ''}`);

function pageHostKind(page: FetchedPage, input: EmployerResearchInput): 'official' | 'careers' | 'third-party' {
  if (!domainMatchesEmployer(page.url, input.employer, input.officialDomain)) return 'third-party';
  return pageIsCareers(page) ? 'careers' : 'official';
}

function containsPhrase(longer: string, shorter: string): boolean {
  return shorter.length >= 4 && (longer.startsWith(`${shorter} `) || longer.endsWith(` ${shorter}`));
}

function namesMatch(employer: string, candidate: string): boolean {
  const a = normalizeEmployer(employer);
  const b = normalizeEmployer(candidate);
  if (!a || !b) return false;
  if (a === b || containsPhrase(b, a) || containsPhrase(a, b)) return true;
  const aTokens = a.split(' ').filter((word) => word.length > 1);
  const bTokens = b.split(' ').filter((word) => word.length > 1);
  const common = aTokens.filter((word) => bTokens.includes(word)).length;
  return common > 0 && common / Math.max(aTokens.length, bTokens.length) >= 0.5;
}

function placesOverlap(inputLocation: string, pageLocations: string[]): boolean | undefined {
  const wanted = clean(inputLocation).toLowerCase();
  if (!wanted || !pageLocations.length) return undefined;
  const wantedTokens = wanted.split(/[^a-z0-9]+/).filter((word) => word.length > 2);
  if (!wantedTokens.length) return undefined;
  return pageLocations.some((place) => {
    const text = clean(place).toLowerCase();
    return wantedTokens.some((token) => text.includes(token));
  });
}

export interface PageIdentityResult {
  identity: 'match' | 'conflict' | 'unknown';
  note: string;
}

function pageEmployerMatches(page: FetchedPage, pageName: string, input: EmployerResearchInput): boolean {
  if (page.employerName) return namesMatch(input.employer, page.employerName);
  if (!pageName) return true;
  return namesMatch(input.employer, pageName) || domainMatchesEmployer(page.url, input.employer, input.officialDomain);
}

function pageLocationResult(page: FetchedPage, inputLocation: string): PageIdentityResult | undefined {
  const overlap = placesOverlap(inputLocation, page.locations ?? []);
  if (overlap === false) {
    const who = clean(page.employerName ?? page.title ?? '') || 'a different employer';
    return { identity: 'conflict', note: `Page ${page.url} is for ${who} in ${(page.locations ?? []).join(', ')}, not ${inputLocation}.` };
  }
  if (overlap === true) return { identity: 'match', note: `Page ${page.url} matches the employer and location.` };
  if (inputLocation && page.text.toLowerCase().includes(inputLocation.toLowerCase())) {
    return { identity: 'match', note: `Page ${page.url} names the employer and location.` };
  }
  return undefined;
}

/** Compares one fetched page with the posting's employer and location. */
export function checkPageIdentity(
  page: FetchedPage,
  input: Pick<EmployerResearchInput, 'employer' | 'location' | 'officialDomain'>,
): PageIdentityResult {
  const pageName = clean(page.employerName ?? page.title ?? '');
  if (!pageEmployerMatches(page, pageName, { employer: input.employer, title: '', officialDomain: input.officialDomain })) {
    return { identity: 'conflict', note: `Page ${page.url} is for a different employer (${pageName || hostOf(page.url)}).` };
  }
  const locationInput = clean(input.location ?? '');
  const locationResult = pageLocationResult(page, locationInput);
  if (locationResult) return locationResult;
  const onEmployerSite = domainMatchesEmployer(page.url, input.employer, input.officialDomain);
  if (onEmployerSite && !locationInput) return { identity: 'match', note: `Page ${page.url} is on the employer's site.` };
  if (onEmployerSite) return { identity: 'unknown', note: `Page ${page.url} is on the employer's site but does not confirm ${locationInput}.` };
  if (locationInput) return { identity: 'unknown', note: `Page ${page.url} names the employer; location was not confirmed.` };
  return { identity: 'match', note: `Page ${page.url} names the employer.` };
}

interface ResearchHit {
  url: string;
  score: number;
  hit: WebSearchHit;
}

function hitScore(hit: WebSearchHit, input: EmployerResearchInput): number {
  const url = hit.url ?? '';
  let score = 0;
  if (domainMatchesEmployer(url, input.employer, input.officialDomain)) score += 4;
  if (/careers?|jobs?/i.test(`${url} ${hit.title}`)) score += 2;
  if (/about|company|who we are|official/i.test(`${url} ${hit.title}`)) score += 1;
  const city = clean(input.location ?? '').split(',')[0].toLowerCase();
  if (city && `${hit.title} ${hit.snippet}`.toLowerCase().includes(city)) score += 1;
  return score;
}

function uniqueByUrl(items: ResearchHit[]): ResearchHit[] {
  const seen = new Set<string>();
  const out: ResearchHit[] = [];
  for (const item of [...items].sort((a, b) => b.score - a.score)) {
    const key = canonicalizeUrl(item.url);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

interface QueryRun {
  hits: ResearchHit[];
  searchQueries: EmployerBrief['searchQueries'];
  unknowns: string[];
}

async function runResearchQueries(input: EmployerResearchInput, deps: EmployerResearchDeps, now: () => number): Promise<QueryRun> {
  const hits: ResearchHit[] = [];
  const searchQueries: EmployerBrief['searchQueries'] = [];
  const unknowns: string[] = [];
  const specs = buildEmployerQueries(input);
  // Validate every query before the first search so no private text can ever leave.
  for (const query of specs) assertNoPrivateText(query.text, input.privateTexts ?? []);
  for (const query of specs) {
    try {
      const found = await deps.search(query.text);
      searchQueries.push({ text: query.text, at: now(), sourceId: deps.searchSourceId ?? 'configured-search' });
      for (const hit of found) {
        if (hit.url && /^https?:\/\//i.test(hit.url)) hits.push({ url: hit.url, score: hitScore(hit, input), hit });
      }
    } catch (error) {
      unknowns.push(`Search failed for "${query.text}": ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (!searchQueries.length) unknowns.push('Search did not run, so no employer research was collected.');
  return { hits, searchQueries, unknowns };
}

async function fetchResearchPages(selected: ResearchHit[], deps: EmployerResearchDeps): Promise<{ pages: FetchedPage[]; unknowns: string[] }> {
  const pages: FetchedPage[] = [];
  const unknowns: string[] = [];
  for (const item of selected) {
    try {
      const page = await deps.fetchPage(item.url);
      if (!page || !clean(page.text)) continue;
      const title = page.title ?? item.hit.title;
      pages.push({ ...page, url: page.url || item.url, ...(title ? { title } : {}) });
    } catch (error) {
      unknowns.push(`Could not read ${item.url}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return { pages, unknowns };
}

interface VerifiedPage {
  page: FetchedPage;
  kind: 'official' | 'careers' | 'third-party';
}

interface PageVerification {
  verifiedPages: VerifiedPage[];
  identityNotes: string[];
  conflictCount: number;
  evidenceUrls: string[];
}

function verifyResearchPages(pages: FetchedPage[], input: EmployerResearchInput): PageVerification {
  const verifiedPages: VerifiedPage[] = [];
  const identityNotes: string[] = [];
  const evidenceUrls: string[] = [];
  let conflictCount = 0;
  for (const page of pages) {
    const result = checkPageIdentity(page, input);
    identityNotes.push(result.note);
    if (result.identity === 'conflict') {
      conflictCount += 1;
      continue;
    }
    if (result.identity !== 'match') continue; // third-party or unconfirmed pages never feed facts
    verifiedPages.push({ page, kind: pageHostKind(page, input) });
    evidenceUrls.push(page.url);
  }
  return { verifiedPages, identityNotes, conflictCount, evidenceUrls };
}

function pageMentionsLocation(page: FetchedPage, location: string): boolean {
  const places = page.locations ?? [];
  const overlap = places.some((place) => {
    const text = clean(place).toLowerCase();
    return text.includes(location) || location.includes(text);
  });
  return overlap || clean(page.text).toLowerCase().includes(location);
}

function decideIdentity(args: {
  input: EmployerResearchInput;
  pagesCount: number;
  verified: PageVerification;
}): EmployerIdentity {
  const { input, pagesCount, verified } = args;
  const hasOfficial = verified.verifiedPages.some((item) => item.kind === 'official' || item.kind === 'careers');
  const location = clean(input.location ?? '').toLowerCase();
  const hasLocationMatch = !!location && verified.verifiedPages.some((item) => pageMentionsLocation(item.page, location));
  if (verified.verifiedPages.length > 0 && (hasOfficial || hasLocationMatch)) {
    const kind = hasOfficial ? ' official page' : ' page';
    const place = input.location ? ` in ${input.location}` : '';
    return {
      verified: true,
      confidence: 'verified',
      notes: [...verified.identityNotes, `Research used the verified employer${kind} for ${clean(input.employer)}${place}.`],
      evidenceUrls: verified.evidenceUrls,
    };
  }
  const mismatch = verified.conflictCount > 0 && verified.verifiedPages.length === 0;
  const verdict = mismatch
    ? `No page matched both ${clean(input.employer)} and ${input.location ?? 'the posting'}; these facts were not used.`
    : pagesCount > 0 ? `Company identity for ${clean(input.employer)} remains unresolved.` : `No employer page was found for ${clean(input.employer)}.`;
  return {
    verified: false,
    confidence: mismatch ? 'mismatch' : 'unresolved',
    notes: [...verified.identityNotes, verdict],
    evidenceUrls: [],
  };
}

function sourceKindFor(page: FetchedPage, kind: VerifiedPage['kind']): ResearchSource['kind'] {
  if (kind !== 'third-party') return kind;
  return /annual report|10-k|investor/i.test(`${page.url} ${page.title ?? ''}`) ? 'financial' : 'third-party';
}

function collectSourcesAndFacts(verifiedPages: VerifiedPage[], now: () => number): { sources: ResearchSource[]; facts: ResearchFact[] } {
  const sources: ResearchSource[] = [];
  const facts: ResearchFact[] = [];
  for (const { page, kind } of verifiedPages) {
    const retrievedAt = now();
    if (!sources.some((source) => canonicalizeUrl(source.url) === canonicalizeUrl(page.url))) {
      const snippet = sentences(page.text)[0];
      sources.push({
        url: page.url,
        ...(page.title ? { title: page.title } : {}),
        retrievedAt,
        kind: sourceKindFor(page, kind),
        ...(snippet ? { snippet: snippet.slice(0, 200) } : {}),
      });
    }
    facts.push(...factsFromPage({ page, kind, retrievedAt, startIndex: facts.length }));
  }
  return { sources, facts };
}

function identityUnknowns(identity: EmployerIdentity): string[] {
  if (identity.verified) return [];
  if (identity.confidence === 'mismatch') return ['The research pages were for a different employer or location, so they were not used.'];
  return ['The employer identity could not be verified from an official page and the posting location.'];
}

function applyIdentityToPriorities(briefPriorities: EmployerBrief['priorities'], identity: EmployerIdentity, postingUrl: string | undefined): void {
  if (identity.verified) return;
  for (const priority of briefPriorities) priority.sourceUrls = priority.sourceUrls.filter((url) => url === postingUrl);
}

/** Runs the employer research with injected search and page readers. Never throws on a failed source. */
export async function researchEmployer(
  input: EmployerResearchInput,
  deps: EmployerResearchDeps,
): Promise<EmployerBrief> {
  const now = deps.now ?? (() => Date.now());
  const at = now();
  const queryRun = await runResearchQueries(input, deps, now);
  const selected = uniqueByUrl(queryRun.hits).slice(0, Math.max(1, deps.maxPages ?? 6));
  const fetched = await fetchResearchPages(selected, deps);
  const verified = verifyResearchPages(fetched.pages, input);
  const identity = decideIdentity({ input, pagesCount: fetched.pages.length, verified });
  const collected = identity.verified ? collectSourcesAndFacts(verified.verifiedPages, now) : { sources: [], facts: [] };
  const inferred = inferredInterviewTopics(input, collected.facts.length, at);
  const facts = [...collected.facts, ...inferred];

  const priorities = buildPriorities(input, identity.verified ? facts : []);
  applyIdentityToPriorities(priorities, identity, input.postingUrl);

  const unknowns = [
    ...queryRun.unknowns,
    ...fetched.unknowns,
    ...identityUnknowns(identity),
    ...(identity.verified ? [] : ['Only verified posting details are used for the three priorities.']),
    ...missingTopicUnknowns(facts),
  ];
  if (!input.postingText && !input.postingUrl && !(input.responsibilities ?? []).length) unknowns.push('No posting text or responsibilities were supplied.');

  return {
    employer: clean(input.employer),
    title: clean(input.title),
    identity,
    facts,
    priorities,
    unknowns: Array.from(new Set(unknowns)),
    sources: collected.sources,
    researchFailed: !identity.verified || !queryRun.searchQueries.length,
    liveExecution: deps.live ? 'live' : 'unverified',
    generatedAt: at,
    searchQueries: queryRun.searchQueries,
  };
}
