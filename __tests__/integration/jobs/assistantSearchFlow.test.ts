import { parseSearchRequest, editSavedSearch, validateSavedSearch, makeAlexSavedSearch } from '../../../src/jobs/assistant/searchFilters';
import { confirmSources, defaultSourceCatalog, enabledSources } from '../../../src/jobs/assistant/sources';
import { buildSearchQueries, googleSearchUrl, runSavedSearch } from '../../../src/jobs/assistant/search';
import { applyDealBreakers, candidatesFromSearchRun, openingToJobRecord, rankOpenings, verifyLeads } from '../../../src/jobs/assistant/leads';
import { briefMarkdown, researchEmployer, type FetchedPage } from '../../../src/jobs/assistant/research';
import type { OpeningCandidate, PostingCheckResult } from '../../../src/jobs/assistant/leads';
import type { SearchProviderAdapter } from '../../../src/jobs/assistant/searchTypes';

const ALEX = 'Prioritize remote or Jackson/Brandon, Mississippi roles at smaller employers, with Houston hybrid as a separate option. '
  + 'Include Assistant Controller, Internal Auditor, Financial Reporting Accountant and Credit Analyst. '
  + 'Favor duties involving statements, controls, audit findings and loan analysis. Prefer direct employer applications.';

describe('job discovery to employer research flow (local fixtures)', () => {
  it('runs from a plain request to one verified opening, a ranked record and an employer brief', async () => {
    const now = Date.parse('2026-12-28T12:00:00Z');
    const parsed = parseSearchRequest(ALEX, { now, id: 'alex-flow', name: 'Alex flow' });
    const filters = editSavedSearch(parsed, { minimumPay: 85000 }, now + 1);
    expect(validateSavedSearch(filters)).toEqual([]);
    const catalog = confirmSources(defaultSourceCatalog(), ['ashby', 'greenhouse-boards', 'lever']);
    expect(enabledSources(catalog).map((source) => source.id)).toEqual(['ashby', 'greenhouse-boards', 'lever']);

    const queries = buildSearchQueries(filters, catalog);
    expect(queries.some((query) => query.kind === 'domain' && query.text.includes('site:jobs.ashbyhq.com'))).toBe(true);
    expect(queries.some((query) => query.kind === 'location' && query.text.includes('"Jackson, MS"'))).toBe(true);
    expect(queries.some((query) => query.kind === 'title' && query.text.includes('"Remote" "MS"'))).toBe(true);

    const boardHits: Record<string, { title: string; snippet: string; url: string }> = {
      'jobs.ashbyhq.com': { title: 'Assistant Controller - Acme Health | Ashby', snippet: 'Remote in MS. Full time.', url: 'https://jobs.ashbyhq.com/acmehealth/req-77' },
      'greenhouse.io': { title: 'Assistant Controller (Remote) - Acme Health | Greenhouse', snippet: 'Remote in MS. Full time.', url: 'https://boards.greenhouse.io/acmehealth/jobs/77' },
      'jobs.lever.co': { title: 'Assistant Controller - Acme Health | Lever', snippet: 'Remote in MS. Full time.', url: 'https://jobs.lever.co/acmehealth/req-77' },
    };
    const google: SearchProviderAdapter = {
      id: 'google', label: 'Google',
      search: async (query) => {
        const board = Object.keys(boardHits).find((domain) => query.includes(`site:${domain}`));
        if (board) return [boardHits[board]];
        if (query.includes('site:boards.greenhouse.io') || query.includes('site:job-boards.greenhouse.io')) return [boardHits['greenhouse.io']];
        return [];
      },
    };
    const run = await runSavedSearch(filters, { google, sources: catalog, now: () => now, live: false });
    expect(run.providerUsed).toEqual({ id: 'google', label: 'Google', mode: 'google' });
    expect(run.liveExecution).toBe('unverified');
    expect(run.status).toBe('ok');
    expect(run.queries.some((query) => query.query.kind === 'domain' && query.hits.length === 1)).toBe(true);
    expect(run.queries.filter((query) => query.hits.length === 1).length).toBeGreaterThanOrEqual(3);

    const candidates: OpeningCandidate[] = candidatesFromSearchRun(run, catalog);
    expect(new Set(candidates.map((item) => item.url)).size).toBe(3);
    expect(candidates.every((item) => item.foundAt === now && !!item.sourceId)).toBe(true);

    const postingText = [
      'Assistant Controller at Acme Health in Jackson, MS.',
      'Requirements: Financial statements, internal controls, loan analysis, CPA.',
      'Nice to have: Excel.',
      'Remote in MS. Prepare monthly reports and support audit findings.',
    ].join('\n');
    const checkPosting = async (): Promise<PostingCheckResult> => ({
      status: 'open', employer: 'Acme Health', title: 'Assistant Controller', requisitionId: 'REQ-77',
      location: 'Jackson, MS', remoteEligibleStates: ['MS'], pay: '$90,000 - $105,000 a year',
      postingText, datePosted: '2026-12-20', checkedAt: now,
      applicationUrl: 'https://careers.acmehealth.com/jobs/REQ-77',
      requirements: ['Financial statements', 'internal controls', 'loan analysis', 'CPA'],
      niceToHave: ['Excel'],
      links: [{ url: 'https://www.linkedin.com/jobs/view/77' }, { url: 'https://careers.acmehealth.com/jobs/REQ-77' }],
    });
    const verified = await verifyLeads(candidates, { checkPosting, catalog, now: () => now });
    expect(verified.openings).toHaveLength(1);
    expect(verified.all).toHaveLength(1);
    expect(verified.merges.length).toBe(candidates.length - 1);
    expect(verified.fuzzy).toEqual([]);
    const opening = verified.openings[0];
    expect(opening.status).toBe('verified-open');
    expect(opening.requisitionId).toBe('REQ-77');
    expect(opening.employer).toBe('Acme Health');
    expect(opening.applicationUrl).toBe('https://careers.acmehealth.com/jobs/REQ-77');
    expect(opening.channel).toBe('employer-portal');
    expect(opening.sources).toHaveLength(3);
    expect(opening.sources.map((source) => source.url)).toEqual(expect.arrayContaining([
      'https://jobs.ashbyhq.com/acmehealth/req-77',
      'https://boards.greenhouse.io/acmehealth/jobs/77',
      'https://jobs.lever.co/acmehealth/req-77',
    ]));
    expect(opening.pay).toMatchObject({ min: 90000, max: 105000, currency: 'USD', period: 'year' });

    const ranked = rankOpenings(verified.openings, {
      qualifications: ['financial statements', 'internal controls', 'loan analysis'],
      preferredLocations: ['Jackson, MS'], remoteStates: ['MS'], minimumPay: 85000, preferDirectEmployers: true,
    });
    expect(ranked[0].ranking?.matched).toEqual(['financial statements', 'internal controls', 'loan analysis']);
    expect(ranked[0].ranking?.gaps).toEqual(['CPA']);
    expect(ranked[0].ranking?.uncertain).toContain('Excel');
    expect(ranked[0].ranking?.directLink).toBe('https://careers.acmehealth.com/jobs/REQ-77');
    expect(ranked[0].ranking?.excluded).toBe(false);
    expect(ranked[0].ranking?.reasons.some((reason) => reason.kind === 'match')).toBe(true);
    expect(ranked[0].ranking?.reasons.some((reason) => reason.kind === 'gap' && reason.detail.includes('CPA'))).toBe(true);

    // Hard limits: the title and Jackson location match; only the stated deal breakers block.
    const hard = editSavedSearch(filters, {
      dealBreakers: ['titles', 'locations'], preferences: filters.preferences.filter((field) => field !== 'titles' && field !== 'locations'),
    }, now + 2);
    const checked = applyDealBreakers(ranked, hard, now);
    expect(checked.passed).toHaveLength(1);
    expect(checked.failed).toEqual([]);
    const strictPay = editSavedSearch(hard, { dealBreakers: ['titles', 'locations', 'minimumPay'], preferences: hard.preferences.filter((field) => field !== 'minimumPay') }, now + 3);
    expect(applyDealBreakers(ranked, strictPay, now).passed).toHaveLength(1);
    const wrongPlace = editSavedSearch(strictPay, { locations: ['Houston, TX'] }, now + 4);
    expect(applyDealBreakers(ranked, wrongPlace, now).failed[0].failures.join(' ')).toContain('Location does not match');

    const record = openingToJobRecord(opening, now);
    expect(record).toMatchObject({ company: 'Acme Health', title: 'Assistant Controller', stage: 'saved', requisitionId: 'REQ-77', applicationUrl: 'https://careers.acmehealth.com/jobs/REQ-77' });
    expect(record.posting).toContain('loan analysis');
    expect(record.sources).toHaveLength(3);

    // A confirmed submission for the same employer and requisition prevents a duplicate application.
    const again = await verifyLeads(candidates, {
      checkPosting, catalog, now: () => now,
      submissions: [{ employer: 'Acme Health', requisitionId: 'REQ-77', submittedAt: now - 100, confirmation: 'CONF-77' }],
    });
    expect(again.openings).toEqual([]);
    expect(again.skipped).toHaveLength(1);
    expect(again.skipped[0].status).toBe('previously-submitted');

    // Employer research for the same job, using local fixtures.
    const pages: Record<string, FetchedPage> = {
      'https://www.acmehealth.com/about': {
        url: 'https://www.acmehealth.com/about', title: 'About Acme Health', employerName: 'Acme Health', locations: ['Jackson, MS'],
        text: 'Acme Health provides community clinic services across Mississippi. Our mission is to serve patients with integrity. Acme Health announced a new clinic in 2026. Acme Health revenue reached $50 million last year.',
      },
      'https://www.acmehealth.com/careers': {
        url: 'https://www.acmehealth.com/careers', title: 'Careers at Acme Health', employerName: 'Acme Health', locations: ['Jackson, MS'],
        text: 'Our finance team values accuracy and internal controls. We offer hybrid work in Jackson, MS.',
      },
      'https://www.jacksonfreepress.com/acme': {
        url: 'https://www.jacksonfreepress.com/acme', title: 'Acme Health news',
        text: 'Acme Health announced a partnership with a local college in Jackson, MS to expand rural training.',
      },
    };
    const researchQueries: string[] = [];
    const research = await researchEmployer({
      employer: 'Acme Health', title: 'Assistant Controller', location: 'Jackson, MS',
      postingUrl: 'https://jobs.ashbyhq.com/acmehealth/req-77', postingText,
      responsibilities: ['Prepare monthly reports and support audit findings', 'Analyze loan portfolio reports'],
      candidateExperiences: ['Prepared monthly reports and supported audit findings for a clinic.'],
      privateTexts: ['My private story about a duplicate payment of $48,000 at the HOA.'],
      officialDomain: 'acmehealth.com',
    }, {
      search: async (query) => {
        researchQueries.push(query);
        return [
          { title: 'About Acme Health', snippet: 'Community clinic services', url: 'https://www.acmehealth.com/about' },
          { title: 'Careers at Acme Health', snippet: 'Finance team', url: 'https://www.acmehealth.com/careers' },
          { title: 'Acme Health news', snippet: 'Partnership', url: 'https://www.jacksonfreepress.com/acme' },
        ];
      },
      fetchPage: async (url) => pages[url],
      now: () => now,
      live: false,
    });
    expect(research.identity.verified).toBe(true);
    expect(research.priorities).toHaveLength(3);
    expect(research.priorities[0].sourceUrls).toEqual(['https://jobs.ashbyhq.com/acmehealth/req-77']);
    expect(research.priorities[0].candidateExperience).toContain('Prepared monthly reports');
    expect(research.facts.some((fact) => fact.kind === 'employer-claim' && fact.sourceUrl === 'https://www.acmehealth.com/about' && fact.passage.length > 30)).toBe(true);
    expect(research.facts.some((fact) => fact.kind === 'inferred')).toBe(true);
    expect(research.liveExecution).toBe('unverified');
    expect(researchQueries.length).toBe(10);
    expect(researchQueries.join(' ')).not.toContain('duplicate payment');
    expect(researchQueries.join(' ')).not.toContain('48,000');
    const markdown = briefMarkdown(research);
    expect(markdown).toContain('## Three priorities');
    expect(markdown).toContain('Live execution was not run');
    expect(markdown).toContain('https://www.acmehealth.com/about');
  });

  it('flags unresolved identity and leaves live execution unverified when no provider is available', async () => {
    const filters = makeAlexSavedSearch(100);
    const noProvider = await runSavedSearch(filters, { sources: defaultSourceCatalog(), now: () => 200, maxQueries: 2 });
    expect(noProvider.status).toBe('browser-fallback');
    expect(noProvider.providerUsed.mode).toBe('browser-link');
    expect(noProvider.liveExecution).toBe('unverified');
    expect(noProvider.browserLinks).toHaveLength(2);
    expect(noProvider.browserLinks[0].url).toBe(googleSearchUrl(noProvider.browserLinks[0].query.text));
    expect(noProvider.notes.join(' ')).toContain('No search provider was configured');

    const postingText = 'Staff Accountant\n- Prepare reconciliations\n- Support audits\n- Analyze loans';
    const brief = await researchEmployer({
      employer: 'Meridian', title: 'Staff Accountant', location: 'Jackson, MS', postingUrl: 'https://jobs.example.com/meridian',
      postingText, responsibilities: ['Prepare reconciliations', 'Support audits', 'Analyze loans'],
      officialDomain: 'meridian.com',
    }, {
      search: async () => [{ title: 'Meridian Capital', snippet: 'New York', url: 'https://www.meridiancapital.com/about' }],
      fetchPage: async () => ({
        url: 'https://www.meridiancapital.com/about', title: 'Meridian Capital', employerName: 'Meridian Capital', locations: ['New York, NY'],
        text: 'Meridian Capital provides investment banking services in New York.',
      }),
      now: () => 300,
      live: false,
    });
    expect(brief.identity.verified).toBe(false);
    expect(brief.identity.confidence).toBe('mismatch');
    expect(brief.identity.notes.join(' ')).toContain('New York, NY');
    expect(brief.researchFailed).toBe(true);
    expect(brief.facts.filter((fact) => fact.kind !== 'inferred')).toEqual([]);
    expect(brief.priorities).toHaveLength(3);
    expect(brief.priorities.every((priority) => priority.sourceUrls.every((url) => url === 'https://jobs.example.com/meridian'))).toBe(true);
    expect(brief.liveExecution).toBe('unverified');
    expect(briefMarkdown(brief)).toContain('Live execution was not run');
  });
});
