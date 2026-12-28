/**
 * Search queries and provider fallback for saved job searches (audit handoff Part 2, section 1).
 *
 * Queries are built by title, domain and location. Google is used when a configured Google integration is
 * available; otherwise another configured provider, the built-in fallback, or a Google search link that the
 * person opens in their browser. The actual source and time of every query are recorded. A search result is
 * only a lead: it never proves that a posting is open.
 */
import { type JobSource, defaultSourceCatalog, enabledSources, isDirectEmployerSource } from './sources';
import type {
  SavedSearchFilters, SavedSearchRun, SearchProviderAdapter, SearchProviderUsed, SearchQuery, SearchQueryResult, WebSearchHit,
} from './searchTypes';

export interface SearchQueryOptions {
  /** Most queries returned in one run. Default 60. */
  maxQueries?: number;
}

type AddQuery = (query: Omit<SearchQuery, 'id'>) => void;

const clean = (value: string): string => value.replace(/\s+/g, ' ').trim();
const quote = (value: string): string => `"${clean(value).replace(/"/g, '')}"`;

/** Google search link for one query (used when no provider is available). */
export function googleSearchUrl(query: string): string {
  return `https://www.google.com/search?q=${encodeURIComponent(query)}`;
}

function exclusionTerms(filters: SavedSearchFilters): string {
  const terms = filters.exclusions.map((item) => `-${quote(item)}`);
  if (filters.preferDirectEmployers) terms.push('-indeed', '-linkedin');
  return terms.join(' ');
}

function contextTerm(filters: SavedSearchFilters): string {
  if (filters.workArrangements.includes('remote')) return quote('Remote');
  if (filters.locations.length) return quote(filters.locations[0]);
  if (filters.hybridLocations.length) return quote(filters.hybridLocations[0]);
  if (filters.remoteStates.length) return quote(filters.remoteStates[0]);
  if (filters.commutingLocations.length) return quote(filters.commutingLocations[0]);
  return '';
}

const RESPONSIBILITY_TERMS = 6;

interface TitleQueryArgs {
  add: AddQuery;
  filters: SavedSearchFilters;
  title: string;
  quoted: string;
  exclusions: string;
}

function addRemoteQueries({ add, filters, title, quoted, exclusions }: TitleQueryArgs) {
  if (!filters.workArrangements.includes('remote')) return;
  if (!filters.remoteStates.length) {
    add({ text: [`${quoted} ${quote('Remote')}`, exclusions].join(' '), kind: 'title', title: title || undefined, location: 'Remote' });
    return;
  }
  for (const state of filters.remoteStates) {
    add({
      text: [`${quoted} ${quote('Remote')} ${quote(state)}`, exclusions].join(' '),
      kind: 'title', title: title || undefined, location: `Remote (${state})`,
    });
  }
}

function addCommutingQuery({ add, filters, title, quoted, exclusions }: TitleQueryArgs) {
  const noPlaces = !filters.locations.length && !filters.hybridLocations.length;
  if (!noPlaces || filters.commutingDistanceMiles === undefined || !filters.commutingLocations.length) return;
  add({
    text: [`${quoted} ${quote(filters.commutingLocations[0])} ${filters.commutingDistanceMiles} miles`, exclusions].filter(Boolean).join(' '),
    kind: 'location', title: title || undefined, location: filters.commutingLocations[0],
  });
}

function addDutyQuery({ add, filters, title, quoted, exclusions }: TitleQueryArgs & { context: string }) {
  if (!title || !filters.responsibilities.length) return;
  const duties = filters.responsibilities.slice(0, RESPONSIBILITY_TERMS).map(quote).join(' OR ');
  const context = contextTerm(filters);
  add({ text: [(`${quoted} (${duties}) ${context}`), exclusions].filter(Boolean).join(' '), kind: 'responsibility', title, location: context ? context.replace(/"/g, '') : undefined });
}

interface TitlePassArgs {
  add: AddQuery;
  filters: SavedSearchFilters;
  exclusions: string;
  context: string;
}

function addTitleQueries({ add, filters, exclusions, context }: TitlePassArgs) {
  const titles = filters.titles.length ? filters.titles : [''];
  const withExclusions = (base: string) => [base, exclusions].filter(Boolean).join(' ');
  const noPlaces = !filters.locations.length && !filters.hybridLocations.length;
  for (const title of titles) {
    const quoted = title ? quote(title) : '';
    const args = { add, filters, title, quoted, exclusions };
    addRemoteQueries(args);
    for (const location of filters.locations) {
      add({ text: withExclusions(`${quoted} ${quote(location)} careers`), kind: 'location', title: title || undefined, location });
    }
    for (const location of filters.hybridLocations) {
      add({ text: withExclusions(`${quoted} ${quote(location)} hybrid`), kind: 'location', title: title || undefined, location });
    }
    addCommutingQuery(args);
    addDutyQuery({ ...args, context });
    if (title && !filters.workArrangements.includes('remote') && noPlaces) {
      add({ text: withExclusions([quoted, context].filter(Boolean).join(' ')), kind: 'title', title });
    }
  }
}

interface DomainArgs {
  add: AddQuery;
  filters: SavedSearchFilters;
  catalog: JobSource[];
  context: string;
}

function addDomainQueries({ add, filters, catalog, context }: DomainArgs) {
  const domains = enabledSources(catalog)
    .filter((source) => source.domains.length > 0)
    .sort((a, b) => Number(isDirectEmployerSource(b)) - Number(isDirectEmployerSource(a)));
  for (const source of domains) {
    for (const title of filters.titles) {
      for (const domain of source.domains) {
        add({
          text: [`site:${domain} ${quote(title)}`, context].filter(Boolean).join(' '),
          kind: 'domain', title, domain, sourceId: source.id, ...(context ? { location: context.replace(/"/g, '') } : {}),
        });
      }
    }
  }
}

/**
 * Builds separate queries by title, domain and location. Only confirmed sources produce domain queries.
 * The person's private text is never an input here.
 */
export function buildSearchQueries(
  filters: SavedSearchFilters,
  catalog: JobSource[] = defaultSourceCatalog(),
  opts: SearchQueryOptions = {},
): SearchQuery[] {
  const maxQueries = Math.max(1, opts.maxQueries ?? 60);
  const queries: SearchQuery[] = [];
  const seen = new Set<string>();
  const add: AddQuery = (query) => {
    const text = clean(query.text);
    if (!text || seen.has(text.toLowerCase())) return;
    seen.add(text.toLowerCase());
    queries.push({ ...query, text, id: `q${queries.length + 1}` });
  };
  const context = contextTerm(filters);
  addTitleQueries({ add, filters, exclusions: exclusionTerms(filters), context });
  addDomainQueries({ add, filters, catalog, context });
  return queries.slice(0, maxQueries).map((query, index) => ({ ...query, id: `q${index + 1}` }));
}

export interface SavedSearchDeps {
  /** A configured Google search integration (for example a search API or the user's signed-in Google tool). */
  google?: SearchProviderAdapter;
  /** Another configured search provider, used when Google is unavailable. */
  configured?: SearchProviderAdapter;
  /** The built-in fallback provider (for example the app's metasearch or Brave). */
  fallback?: SearchProviderAdapter;
  sources?: JobSource[];
  now?: () => number;
  maxQueries?: number;
  /** True only when a real provider ran. Local fixtures stay 'unverified'. */
  live?: boolean;
  openBrowser?: (url: string) => Promise<void> | void;
}

interface PlannedProvider {
  adapter: SearchProviderAdapter;
  mode: SearchProviderUsed['mode'];
}

function providerPlan(deps: SavedSearchDeps): PlannedProvider[] {
  const plan: PlannedProvider[] = [];
  if (deps.google) plan.push({ adapter: deps.google, mode: 'google' });
  if (deps.configured) plan.push({ adapter: deps.configured, mode: 'configured' });
  if (deps.fallback) plan.push({ adapter: deps.fallback, mode: 'fallback' });
  return plan;
}

function normalizeHits(hits: unknown): WebSearchHit[] {
  if (!Array.isArray(hits)) return [];
  const out: WebSearchHit[] = [];
  for (const raw of hits) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as { title?: unknown; snippet?: unknown; url?: unknown; publishedAt?: unknown };
    const title = typeof item.title === 'string' ? clean(item.title) : '';
    const snippet = typeof item.snippet === 'string' ? clean(item.snippet) : '';
    const url = typeof item.url === 'string' ? item.url.trim() : undefined;
    if (!title && !snippet && !url) continue;
    out.push({
      title: title || url || 'Untitled result',
      snippet,
      ...(url ? { url } : {}),
      ...(typeof item.publishedAt === 'string' && item.publishedAt ? { publishedAt: item.publishedAt } : {}),
    });
  }
  return out;
}

interface UsedProvider {
  label: string;
  mode: SearchProviderUsed['mode'];
  count: number;
}

interface AttemptResult {
  result: SearchQueryResult;
  used?: { key: string; provider: UsedProvider };
}

async function attemptQuery(query: SearchQuery, plan: PlannedProvider[], now: () => number): Promise<AttemptResult> {
  const errors: string[] = [];
  for (const { adapter, mode } of plan) {
    try {
      const hits = normalizeHits(await adapter.search(query.text));
      return {
        result: { query, providerId: adapter.id, searchedAt: now(), hits },
        used: { key: `${adapter.id}:${mode}`, provider: { label: adapter.label, mode, count: 1 } },
      };
    } catch (cause) {
      errors.push(`${adapter.label}: ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }
  const failure = errors.join(' | ') || 'No search provider is configured.';
  return { result: { query, providerId: 'browser-link', searchedAt: now(), hits: [], error: failure } };
}

function usedProvider(usedModes: Map<string, UsedProvider>): SearchProviderUsed {
  const top = Array.from(usedModes.entries()).sort((a, b) => b[1].count - a[1].count)[0];
  if (!top) return { id: 'browser-link', label: 'Google search link in the browser', mode: 'browser-link' };
  return { id: top[0].split(':')[0], label: top[1].label, mode: top[1].mode };
}

function runNotes(planCount: number, providerUsed: SearchProviderUsed, browserCount: number): string[] {
  const notes: string[] = [];
  if (!planCount) notes.push('No search provider was configured. Open the Google search links in the browser and identify the source you use.');
  else if (providerUsed.mode !== 'google') notes.push(`Google was not available. The actual source used was ${providerUsed.label}.`);
  if (browserCount && planCount) notes.push(`${browserCount} ${browserCount === 1 ? 'query' : 'queries'} had no provider answer and were left as browser links.`);
  notes.push('A search result is a lead only. Check the employer or portal page before treating a position as open.');
  return notes;
}

/**
 * Runs a saved search through the best available provider. Each query records the provider that actually
 * answered. If no provider answers a query, its Google search link is returned for the browser instead.
 */
export async function runSavedSearch(
  filters: SavedSearchFilters,
  deps: SavedSearchDeps = {},
): Promise<SavedSearchRun> {
  const now = deps.now ?? (() => Date.now());
  const ranAt = now();
  const queries = buildSearchQueries(filters, deps.sources ?? defaultSourceCatalog(), { maxQueries: deps.maxQueries });
  const plan = providerPlan(deps);
  const results: SearchQueryResult[] = [];
  const browserLinks: SavedSearchRun['browserLinks'] = [];
  const usedModes = new Map<string, UsedProvider>();

  for (const query of queries) {
    const attempt = await attemptQuery(query, plan, now);
    results.push(attempt.result);
    if (attempt.used) {
      const current = usedModes.get(attempt.used.key);
      if (current) current.count += 1;
      else usedModes.set(attempt.used.key, attempt.used.provider);
    } else {
      browserLinks.push({ query, url: googleSearchUrl(query.text) });
    }
  }

  const providerUsed = usedProvider(usedModes);
  const answered = results.length - browserLinks.length;
  const status: SavedSearchRun['status'] = answered === 0 ? 'browser-fallback' : browserLinks.length > 0 ? 'partial' : 'ok';
  const run: SavedSearchRun = {
    filtersId: filters.id,
    ranAt,
    queries: results,
    browserLinks,
    providerUsed,
    status,
    liveExecution: deps.live ? 'live' : 'unverified',
    notes: runNotes(plan.length, providerUsed, browserLinks.length),
  };
  if (deps.openBrowser && browserLinks.length) {
    await Promise.resolve(deps.openBrowser(browserLinks[0].url)).catch(() => undefined);
  }
  return run;
}

/** Opens the first browser fallback link, if any. Returns the opened link or null. */
export async function openSearchFallback(
  run: SavedSearchRun,
  openBrowser: (url: string) => Promise<void> | void,
): Promise<string | null> {
  const first = run.browserLinks[0];
  if (!first) return null;
  try {
    await Promise.resolve(openBrowser(first.url));
    return first.url;
  } catch {
    return null;
  }
}

/** Résumé scoring stays separate from discovery. Never upload a résumé to a third-party scorer without explicit consent. */
export const RESUME_SCORING_NOTE =
  'Résumé scoring is separate from job discovery. Do not upload a résumé to RezPass.com or any other third-party scorer without explicit consent.';

/** True only when the person gave explicit consent for a third-party résumé upload. */
export function mayUploadResumeToThirdParty(consent: boolean | undefined): boolean {
  return consent === true;
}

const normalizeText = (value: string): string => value.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Returns the first fragment of private text that would leak into a search query, or null.
 * Used to keep résumé text and private stories out of employer and job search queries.
 */
export function findPrivateTextLeak(query: string, privateTexts: string[]): string | null {
  const q = normalizeText(query);
  if (!q) return null;
  for (const raw of privateTexts) {
    const privateText = normalizeText(raw);
    if (!privateText) continue;
    if (privateText.length >= 12 && q.includes(privateText)) return privateText;
    const words = privateText.split(' ').filter((word) => word.length > 1);
    for (let i = 0; i + 4 <= words.length; i += 1) {
      const shingle = words.slice(i, i + 4).join(' ');
      if (shingle.length >= 16 && q.includes(shingle)) return shingle;
    }
  }
  return null;
}

/** Throws a plain error when a query would include private résumé or story text. */
export function assertNoPrivateText(query: string, privateTexts: string[]): string {
  const leak = findPrivateTextLeak(query, privateTexts);
  if (leak) throw new Error('The search query would include private résumé or story text. Remove it before searching.');
  return query;
}
