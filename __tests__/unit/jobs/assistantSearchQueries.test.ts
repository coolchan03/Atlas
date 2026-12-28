import { buildSearchQueries, googleSearchUrl, runSavedSearch, openSearchFallback, mayUploadResumeToThirdParty, findPrivateTextLeak, assertNoPrivateText } from '../../../src/jobs/assistant/search';
import { makeAlexSavedSearch, editSavedSearch } from '../../../src/jobs/assistant/searchFilters';
import { confirmSources, defaultSourceCatalog, enabledSources } from '../../../src/jobs/assistant/sources';
import type { SearchProviderAdapter } from '../../../src/jobs/assistant/searchTypes';

const adapter = (id: string, label: string, search: SearchProviderAdapter['search']): SearchProviderAdapter => ({ id, label, search });

describe('saved search queries', () => {
  it('builds separate queries by title, domain and location from confirmed sources only', () => {
    const filters = makeAlexSavedSearch(0);
    const catalog = confirmSources(defaultSourceCatalog(), ['ashby', 'greenhouse-boards']);
    const queries = buildSearchQueries(filters, catalog);
    const texts = queries.map((query) => query.text);
    expect(texts).toContain('"Assistant Controller" "Remote" "MS" -indeed -linkedin');
    expect(texts).toContain('"Assistant Controller" "Jackson, MS" careers -indeed -linkedin');
    expect(texts).toContain('"Assistant Controller" "Houston, TX" hybrid -indeed -linkedin');
    expect(texts).toContain('"Assistant Controller" ("statements" OR "controls" OR "audit findings" OR "loan analysis") "Remote" -indeed -linkedin');
    expect(texts).toContain('site:jobs.ashbyhq.com "Assistant Controller" "Remote"');
    expect(texts).toContain('site:boards.greenhouse.io "Credit Analyst" "Remote"');
    expect(texts.some((text) => text.includes('site:myworkdayjobs.com'))).toBe(false);
    expect(texts.some((text) => text.includes('site:jobs.lever.co'))).toBe(false);
    expect(new Set(queries.map((query) => query.kind))).toEqual(new Set(['title', 'domain', 'location', 'responsibility']));
    expect(queries.every((query) => query.id && query.text)).toBe(true);
    expect(new Set(texts).size).toBe(texts.length);
  });

  it('caps the number of queries and adds exclusions only as search operators', () => {
    const filters = editSavedSearch(makeAlexSavedSearch(0), { exclusions: ['staffing agency'], preferDirectEmployers: false }, 1);
    const catalog = confirmSources(defaultSourceCatalog(), ['ashby']);
    const queries = buildSearchQueries(filters, catalog, { maxQueries: 4 });
    expect(queries).toHaveLength(4);
    expect(queries[0].text).toContain('-"staffing agency"');
    expect(googleSearchUrl('a b')).toBe('https://www.google.com/search?q=a%20b');
  });

  it('uses Google when available and records the provider, query source and time', async () => {
    const filters = makeAlexSavedSearch(0);
    const catalog = confirmSources(defaultSourceCatalog(), ['ashby']);
    const google = adapter('google-cse', 'Google Programmable Search', async (query) => [
      { title: 'Assistant Controller - Acme Health', snippet: `Result for ${query}`, url: 'https://jobs.ashbyhq.com/acmehealth/1', publishedAt: '2026-12-20' },
    ]);
    const run = await runSavedSearch(filters, { google, sources: catalog, now: () => 1234, maxQueries: 3 });
    expect(run.providerUsed).toEqual({ id: 'google-cse', label: 'Google Programmable Search', mode: 'google' });
    expect(run.status).toBe('ok');
    expect(run.liveExecution).toBe('unverified');
    expect(run.queries).toHaveLength(3);
    expect(run.queries[0].searchedAt).toBe(1234);
    expect(run.queries[0].providerId).toBe('google-cse');
    expect(run.queries[0].hits[0].url).toBe('https://jobs.ashbyhq.com/acmehealth/1');
    expect(run.notes.join(' ')).not.toContain('Google was not available');
  });

  it('falls back to another configured provider and says which source was actually used', async () => {
    const filters = makeAlexSavedSearch(0);
    const google = adapter('google', 'Google', async () => { throw new Error('not configured'); });
    const configured = adapter('brave', 'Brave Search', async () => [{ title: 'Role - Acme', snippet: 'snippet', url: 'https://jobs.lever.co/acme/1' }]);
    const run = await runSavedSearch(filters, { google, configured, now: () => 50, maxQueries: 2, live: true });
    expect(run.providerUsed).toEqual({ id: 'brave', label: 'Brave Search', mode: 'configured' });
    expect(run.status).toBe('ok');
    expect(run.liveExecution).toBe('live');
    expect(run.notes.join(' ')).toContain('Google was not available. The actual source used was Brave Search.');
    expect(run.queries.every((query) => query.providerId === 'brave')).toBe(true);
  });

  it('offers Google browser links when no provider is configured, and opens the first link', async () => {
    const filters = makeAlexSavedSearch(0);
    const opened: string[] = [];
    const run = await runSavedSearch(filters, { now: () => 99, maxQueries: 2, openBrowser: (url) => { opened.push(url); } });
    expect(run.status).toBe('browser-fallback');
    expect(run.providerUsed).toEqual({ id: 'browser-link', label: 'Google search link in the browser', mode: 'browser-link' });
    expect(run.browserLinks).toHaveLength(2);
    expect(run.browserLinks[0].url).toContain('https://www.google.com/search?q=');
    expect(run.queries.every((query) => query.hits.length === 0 && query.providerId === 'browser-link')).toBe(true);
    expect(opened).toEqual([run.browserLinks[0].url]);
    expect(run.notes.join(' ')).toContain('No search provider was configured');
    expect(run.notes.join(' ')).toContain('A search result is a lead only');
    const again: string[] = [];
    expect(await openSearchFallback(run, (url) => { again.push(url); })).toBe(run.browserLinks[0].url);
    expect(again).toEqual([run.browserLinks[0].url]);
    expect(await openSearchFallback({ ...run, browserLinks: [] }, () => undefined)).toBeNull();
  });

  it('keeps successful queries and leaves only failed queries as browser links', async () => {
    const filters = makeAlexSavedSearch(0);
    const google = adapter('google', 'Google', async (query) => {
      if (query.includes('Jackson')) throw new Error('rate limited');
      return [{ title: 'Role - Acme', snippet: 'snippet', url: 'https://jobs.lever.co/acme/1' }];
    });
    const run = await runSavedSearch(filters, { google, now: () => 10, maxQueries: 4 });
    expect(run.status).toBe('partial');
    expect(run.browserLinks).toHaveLength(1);
    expect(run.browserLinks[0].query.text).toContain('Jackson');
    expect(run.queries.find((query) => query.query.text.includes('Jackson'))?.error).toContain('rate limited');
    expect(run.providerUsed.mode).toBe('google');
  });

  it('keeps private résumé and story text out of search queries and needs explicit consent for third-party scoring', () => {
    const resume = 'I saved the HOA $48,000 after finding a duplicate payment.';
    expect(findPrivateTextLeak('"Assistant Controller" "Remote" "MS"', [resume])).toBeNull();
    expect(findPrivateTextLeak('controller saved the hoa 48000 after finding', [resume])).toBe('saved the hoa 48');
    expect(() => assertNoPrivateText(`roles ${resume}`, [resume])).toThrow(/private résumé or story text/);
    expect(assertNoPrivateText('"Credit Analyst" "Jackson"', [resume])).toBe('"Credit Analyst" "Jackson"');
    expect(mayUploadResumeToThirdParty(undefined)).toBe(false);
    expect(mayUploadResumeToThirdParty(false)).toBe(false);
    expect(mayUploadResumeToThirdParty(true)).toBe(true);
    expect(enabledSources(defaultSourceCatalog())).toEqual([]);
  });
});
