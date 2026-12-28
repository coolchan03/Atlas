import {
  applyDealBreakers, candidatesFromSearchRun, channelForUrl, dedupeOpenings, dealBreakerCheck, extractRequirements,
  findPreviousSubmission, isConfirmedOpen, normalizeEmployer, normalizePay, openingId, openingToJobRecord, rankOpening,
  rankOpenings, verifyLeads, verifyOpening,
  type OpeningCandidate, type PostingCheckResult, type SubmissionRecord, type VerifiedOpening,
} from '../../../src/jobs/assistant/leads';
import { makeAlexSavedSearch, editSavedSearch } from '../../../src/jobs/assistant/searchFilters';
import { confirmSources, defaultSourceCatalog, sourceForUrl } from '../../../src/jobs/assistant/sources';
import type { SavedSearchRun } from '../../../src/jobs/assistant/searchTypes';

const candidate = (over: Partial<OpeningCandidate> = {}): OpeningCandidate => ({
  employer: 'Acme Health',
  title: 'Assistant Controller',
  url: 'https://jobs.ashbyhq.com/acmehealth/123',
  foundAt: 100,
  snippet: 'Assistant Controller at Acme Health. Remote in MS.',
  postingSnapshot: 'Assistant Controller at Acme Health. Remote in MS.',
  ...over,
});

const openCheck = (over: Partial<PostingCheckResult> = {}): PostingCheckResult => ({
  status: 'open',
  employer: 'Acme Health',
  title: 'Assistant Controller',
  requisitionId: 'REQ-42',
  location: 'Jackson, MS',
  remoteEligibleStates: ['MS'],
  pay: '$85,000 - $95,000 a year',
  postingText: 'About the role. Requirements: Excel, CPA. Duties include loan analysis and financial statements. Remote in MS.',
  datePosted: '2026-12-20',
  checkedAt: 500,
  links: [{ url: 'https://www.linkedin.com/jobs/view/1' }, { url: 'https://careers.acmehealth.com/jobs/REQ-42' }],
  ...over,
});

describe('lead verification', () => {
  it('never treats a search result as an open posting without a verification check', async () => {
    const opening = await verifyOpening(candidate(), { now: () => 1000 });
    expect(opening.status).toBe('unverified');
    expect(opening.skip).toBe(false);
    expect(isConfirmedOpen(opening)).toBe(false);
    expect(opening.statusReason).toContain('not checked');
    expect(opening.snapshotSource).toBe('search-snippet');
    expect(opening.payUnknown).toBe(true);
    expect(opening.locationRestrictionUnknown).toBe(true);
    expect(opening.sources[0].url).toBe('https://jobs.ashbyhq.com/acmehealth/123');
    expect(opening.channel).toBe('authorized-portal');
  });

  it('records employer, requisition, application portal, pay, snapshot, sources, date checked and channel', async () => {
    const opening = await verifyOpening(candidate(), {
      checkPosting: async () => openCheck({ finalUrl: 'https://jobs.ashbyhq.com/acmehealth/123?utm_source=board' }),
      now: () => 1000,
    });
    expect(opening.status).toBe('verified-open');
    expect(isConfirmedOpen(opening)).toBe(true);
    expect(opening.requisitionId).toBe('REQ-42');
    expect(opening.applicationUrl).toBe('https://careers.acmehealth.com/jobs/REQ-42');
    expect(opening.canonicalApplicationUrl).toBe('https://careers.acmehealth.com/jobs/REQ-42');
    expect(opening.channel).toBe('employer-portal');
    expect(opening.location).toBe('Jackson, MS');
    expect(opening.remoteEligibleStates).toEqual(['MS']);
    expect(opening.pay).toEqual({ min: 85000, max: 95000, currency: 'USD', period: 'year', raw: '$85,000 - $95,000 a year' });
    expect(opening.payUnknown).toBe(false);
    expect(opening.locationRestrictionUnknown).toBe(false);
    expect(opening.postingSnapshot).toContain('Requirements: Excel, CPA.');
    expect(opening.snapshotSource).toBe('posting-page');
    expect(opening.dateChecked).toBe(500);
    expect(opening.datePosted).toBe(Date.parse('2026-12-20'));
    expect(opening.sources).toHaveLength(1);
    expect(opening.sources[0]).toMatchObject({
      url: 'https://jobs.ashbyhq.com/acmehealth/123', canonicalUrl: 'https://jobs.ashbyhq.com/acmehealth/123', checkedAt: 1000,
    });
    expect(opening.sources.every((source) => source.checkedAt === 1000 || source.checkedAt === 500)).toBe(true);
    expect(opening.id).toBe(openingId('Acme Health', 'REQ-42', 'https://careers.acmehealth.com/jobs/REQ-42'));
  });

  it('skips closed, withdrawn and previously submitted postings unless reopened for review', async () => {
    const closed = await verifyOpening(candidate(), { checkPosting: async () => openCheck({ status: 'closed' }), now: () => 1 });
    expect(closed.status).toBe('closed');
    expect(closed.skip).toBe(true);
    const reopenedClosed = await verifyOpening(candidate({ reopenedForReview: true }), { checkPosting: async () => openCheck({ status: 'closed' }), now: () => 1 });
    expect(reopenedClosed.skip).toBe(false);
    expect(reopenedClosed.statusReason).toContain('Reopened for review');
    const withdrawn = await verifyOpening(candidate(), { checkPosting: async () => openCheck({ status: 'withdrawn' }), now: () => 1 });
    expect(withdrawn.status).toBe('withdrawn');
    expect(withdrawn.skip).toBe(true);

    const submissions: SubmissionRecord[] = [{ employer: 'Acme Health', requisitionId: 'REQ-42', submittedAt: 400, confirmation: 'ABC123' }];
    const previous = await verifyOpening(candidate(), { checkPosting: async () => openCheck(), submissions, now: () => 1 });
    expect(previous.status).toBe('previously-submitted');
    expect(previous.skip).toBe(true);
    expect(previous.statusReason).toContain('confirmed submission');
    const reopened = await verifyOpening(candidate({ reopenedForReview: true }), { checkPosting: async () => openCheck(), submissions, now: () => 1 });
    expect(reopened.status).toBe('previously-submitted');
    expect(reopened.skip).toBe(false);
  });

  it('reports a failed or unknown posting check as unverified with a plain reason', async () => {
    const failed = await verifyOpening(candidate(), { checkPosting: async () => { throw new Error('site timed out'); }, now: () => 1 });
    expect(failed.status).toBe('unverified');
    expect(failed.statusReason).toContain('site timed out');
    expect(failed.skip).toBe(false);
    const unknown = await verifyOpening(candidate(), { checkPosting: async () => openCheck({ status: 'unknown' }), now: () => 1 });
    expect(unknown.status).toBe('unverified');
    expect(unknown.statusReason).toContain('did not confirm');
  });

  it('normalizes pay forms and parses candidates from search results', () => {
    expect(normalizePay('€40,000')).toEqual({ min: 40000, currency: 'EUR', period: 'year', raw: '€40,000' });
    expect(normalizePay('$25 per hour')).toMatchObject({ min: 25, currency: 'USD', period: 'hour' });
    expect(normalizePay(90000)).toEqual({ min: 90000, period: 'year' });
    expect(normalizePay({ min: 30, max: 40, period: 'hour' })).toMatchObject({ min: 30, max: 40, period: 'hour' });
    expect(normalizePay('')).toBeUndefined();
    expect(normalizePay('competitive')).toEqual({ raw: 'competitive', period: 'unknown' });
    expect(normalizeEmployer('Acme Health, Inc.')).toBe('acme health');

    const run: SavedSearchRun = {
      filtersId: 'alex', ranAt: 10, browserLinks: [], notes: [], status: 'ok', liveExecution: 'unverified',
      providerUsed: { id: 'google', label: 'Google', mode: 'google' },
      queries: [{
        query: { id: 'q1', text: 'q', kind: 'title' }, providerId: 'google', searchedAt: 10,
        hits: [
          { title: 'Assistant Controller - Acme Health | Greenhouse', snippet: 'Remote in MS', url: 'https://boards.greenhouse.io/acmehealth/jobs/REQ-42', publishedAt: '2026-12-20' },
          { title: 'No link result', snippet: 'ignored' },
          { title: 'Credit Analyst', snippet: 'Board result', url: 'https://jobs.lever.co/acmehealth/credit-analyst' },
        ],
      }],
    };
    const catalog = defaultSourceCatalog();
    const candidates = candidatesFromSearchRun(run, catalog);
    expect(candidates).toHaveLength(2);
    expect(candidates[0]).toMatchObject({ employer: 'Acme Health', title: 'Assistant Controller', url: 'https://boards.greenhouse.io/acmehealth/jobs/REQ-42', sourceId: 'greenhouse-boards', foundAt: 10 });
    expect(candidates[0].datePosted).toBe(Date.parse('2026-12-20'));
    expect(candidates[1]).toMatchObject({ employer: 'Acmehealth', title: 'Credit Analyst', sourceId: 'lever', foundAt: 10 });
    expect(sourceForUrl(candidates[0].url, catalog)?.id).toBe('greenhouse-boards');
  });

  it('finds previous submissions by employer + requisition and by canonical application URL', () => {
    const opening = {
      employer: 'Acme Health', requisitionId: 'REQ-42',
      applicationUrl: 'https://careers.acmehealth.com/jobs/REQ-42?utm_source=mail',
    };
    expect(findPreviousSubmission(opening, [{ employer: 'Acme Health, Inc.', requisitionId: 'req-42', submittedAt: 1 }])).toBeDefined();
    expect(findPreviousSubmission(opening, [{ employer: 'Acme Health', requisitionId: 'REQ-99', submittedAt: 1 }])).toBeUndefined();
    expect(findPreviousSubmission({ employer: 'Acme Health' }, [])).toBeUndefined();
    expect(findPreviousSubmission(opening, [{ employer: 'Other', applicationUrl: 'https://careers.acmehealth.com/jobs/REQ-42', submittedAt: 2 }])).toBeDefined();
  });

  it('maps channels from the application link', () => {
    const catalog = defaultSourceCatalog();
    expect(channelForUrl('https://careers.acmehealth.com/jobs/1', catalog)).toBe('employer-portal');
    expect(channelForUrl('https://boards.greenhouse.io/acmehealth/jobs/1', catalog)).toBe('authorized-portal');
    expect(channelForUrl('https://www.linkedin.com/jobs/view/1', catalog)).toBe('third-party-board');
    expect(channelForUrl('', catalog)).toBe('unknown');
  });
});

describe('opening deduplication', () => {
  it('merges the same opening on three boards into one record with three sources', async () => {
    const catalog = confirmSources(defaultSourceCatalog(), ['ashby', 'greenhouse-boards', 'lever']);
    const boards = [
      { url: 'https://jobs.ashbyhq.com/acmehealth/abc', source: 'ashby' },
      { url: 'https://boards.greenhouse.io/acmehealth/jobs/REQ-42', source: 'greenhouse-boards' },
      { url: 'https://jobs.lever.co/acmehealth/xyz', source: 'lever' },
    ];
    const checkPosting = async (): Promise<PostingCheckResult> => openCheck({
      applicationUrl: 'https://careers.acmehealth.com/jobs/REQ-42',
      postingText: 'Requirements: Excel, CPA. Loan analysis. Remote in MS.',
    });
    const candidates = boards.map((board, index) => candidate({ url: board.url, employer: index === 2 ? 'Acme Health LLC' : 'Acme Health', title: index === 1 ? 'Assistant Controller (Remote)' : 'Assistant Controller' }));
    const result = await verifyLeads(candidates, { checkPosting, catalog, now: () => 600 });
    expect(result.openings).toHaveLength(1);
    expect(result.merges).toHaveLength(2);
    expect(result.merges.every((merge) => merge.reason === 'employer+requisition' || merge.reason === 'canonical-url')).toBe(true);
    const opening = result.openings[0];
    expect(opening.sources).toHaveLength(3);
    expect(opening.sources.map((source) => source.url)).toEqual(expect.arrayContaining(boards.map((board) => board.url)));
    expect(opening.applicationUrl).toBe('https://careers.acmehealth.com/jobs/REQ-42');
    expect(opening.requisitionId).toBe('REQ-42');
    expect(opening.status).toBe('verified-open');
    expect(opening.channel).toBe('employer-portal');
    expect(opening.fuzzyMatch).toBeFalsy();
    expect(result.fuzzy).toEqual([]);
  });

  it('merges two leads that share only their canonical application URL', async () => {
    const id = 'https://careers.acmehealth.com/jobs/REQ-9';
    const a = await verifyOpening(candidate({ url: 'https://jobs.ashbyhq.com/acmehealth/9', applicationUrl: id, requisitionId: undefined }), { now: () => 1 });
    const b = await verifyOpening(candidate({ url: 'https://jobs.lever.co/acmehealth/9', applicationUrl: `${id}?utm_source=board`, requisitionId: undefined }), { now: () => 1 });
    const deduped = dedupeOpenings([a, b]);
    expect(deduped.openings).toHaveLength(1);
    expect(deduped.openings[0].sources.map((source) => source.url)).toEqual(expect.arrayContaining([
      'https://jobs.ashbyhq.com/acmehealth/9', 'https://jobs.lever.co/acmehealth/9',
    ]));
    expect(deduped.merges).toEqual([expect.objectContaining({ reason: 'canonical-url' })]);
  });

  it('flags a fuzzy match for review and preserves separate similar titles with different requisitions', async () => {
    const checkPosting = async (c: OpeningCandidate): Promise<PostingCheckResult> => openCheck({
      requisitionId: c.requisitionId,
      title: c.title,
      applicationUrl: c.applicationUrl,
      links: [],
    });
    const one = await verifyOpening(candidate({ url: 'https://careers.acmehealth.com/a', employer: 'Acme Health LLC', title: 'Staff Accountant', applicationUrl: 'https://careers.acmehealth.com/a' }), { checkPosting, now: () => 1 });
    const fuzzy = await verifyOpening(candidate({ url: 'https://careers.acmehealth.com/b', employer: 'Acme Health Inc', title: 'Staff Accountant', applicationUrl: 'https://careers.acmehealth.com/b' }), { checkPosting, now: () => 1 });
    const deduped = dedupeOpenings([one, fuzzy]);
    expect(deduped.openings).toHaveLength(2);
    expect(deduped.merges).toEqual([]);
    expect(deduped.fuzzy).toHaveLength(1);
    expect(deduped.openings[1].fuzzyMatch).toBe(true);
    expect(deduped.openings[1].reviewNote).toContain('Possible duplicate');

    const reqA = await verifyOpening(candidate({ url: 'https://careers.acmehealth.com/c', title: 'Senior Accountant', requisitionId: 'REQ-1', applicationUrl: 'https://careers.acmehealth.com/c' }), { checkPosting, now: () => 1 });
    const reqB = await verifyOpening(candidate({ url: 'https://careers.acmehealth.com/d', title: 'Staff Accountant', requisitionId: 'REQ-2', applicationUrl: 'https://careers.acmehealth.com/d' }), { checkPosting, now: () => 1 });
    const separate = dedupeOpenings([reqA, reqB]);
    expect(separate.openings).toHaveLength(2);
    expect(separate.merges).toEqual([]);
    expect(separate.fuzzy).toEqual([]);
  });
});

describe('ranking and deal breakers', () => {
  const baseOpening = (over: Partial<VerifiedOpening> = {}): VerifiedOpening => ({
    id: 'opening-1', employer: 'Acme Health', title: 'Assistant Controller', requisitionId: 'REQ-42',
    applicationUrl: 'https://careers.acmehealth.com/jobs/REQ-42', canonicalApplicationUrl: 'https://careers.acmehealth.com/jobs/REQ-42',
    sources: [{ url: 'https://careers.acmehealth.com/jobs/REQ-42', canonicalUrl: 'https://careers.acmehealth.com/jobs/REQ-42', foundAt: 1 }],
    status: 'verified-open', skip: false, reopenedForReview: false, channel: 'employer-portal', location: 'Jackson, MS',
    remoteEligibleStates: ['MS'],
    pay: { min: 90000, max: 100000, currency: 'USD', period: 'year' },
    payUnknown: false, locationRestrictionUnknown: false,
    postingSnapshot: 'Requirements: Excel, CPA. Duties include loan analysis and financial statements. Nice to have: Power BI. Remote in MS.',
    snapshotSource: 'posting-page', dateChecked: 500, datePosted: Date.parse('2026-12-20'),
    requirements: ['Excel', 'CPA'], niceToHave: ['Power BI'],
    ...over,
  });

  it('shows matched qualifications, gaps, uncertain items and a direct link without inventing experience', () => {
    const opening = baseOpening();
    const ranked = rankOpening(opening, {
      qualifications: ['loan analysis', 'financial statements', 'tax audit'],
      preferredLocations: ['Jackson, MS'], minimumPay: 85000, preferDirectEmployers: true,
    });
    const ranking = ranked.ranking!;
    expect(ranking.matched).toEqual(['loan analysis', 'financial statements']);
    expect(ranking.matched).not.toContain('tax audit');
    expect(ranking.gaps).toEqual(['Excel', 'CPA']);
    expect(ranking.uncertain).toContain('Power BI');
    expect(ranking.directLink).toBe('https://careers.acmehealth.com/jobs/REQ-42');
    expect(ranking.excluded).toBe(false);
    expect(ranking.score).toBeGreaterThan(0);
    expect(ranking.reasons.map((reason) => reason.kind)).toEqual(expect.arrayContaining(['match', 'gap', 'uncertain', 'direct-link', 'preference']));
    expect(ranking.reasons.some((reason) => reason.detail.includes('Matched qualification: tax audit'))).toBe(false);
    expect(ranking.reasons.some((reason) => reason.detail === 'Direct link: https://careers.acmehealth.com/jobs/REQ-42')).toBe(true);
  });

  it('covers a requirement only from a confirmed qualification and excludes failures', () => {
    const covered = rankOpening(baseOpening(), { qualifications: ['Advanced Excel modeling', 'CPA'] }).ranking!;
    expect(covered.gaps).toEqual([]);
    const underpaid = rankOpening(baseOpening({ pay: { min: 60000, max: 70000, period: 'year', currency: 'USD' } }), { qualifications: [], minimumPay: 85000 }).ranking!;
    expect(underpaid.excluded).toBe(true);
    expect(underpaid.reasons.some((reason) => reason.kind === 'excluded' && reason.detail.includes('below the minimum'))).toBe(true);
    const excludedTerm = rankOpening(baseOpening({ postingSnapshot: 'Staffing agency submissions only. Requirements: Excel.' }), { qualifications: [], exclusions: ['staffing agency'] }).ranking!;
    expect(excludedTerm.excluded).toBe(true);
    expect(excludedTerm.reasons.some((reason) => reason.detail.includes('staffing agency'))).toBe(true);
    const unknownPay = rankOpening(baseOpening({ pay: undefined, payUnknown: true }), { qualifications: [] }).ranking!;
    expect(unknownPay.uncertain).toContain('Pay is not stated.');
    const thirdParty = rankOpening(baseOpening({ channel: 'third-party-board' }), { qualifications: [], preferDirectEmployers: true }).ranking!;
    expect(thirdParty.reasons.some((reason) => reason.detail.includes('Third-party board link'))).toBe(true);
    expect(thirdParty.score).toBeLessThan(rankOpening(baseOpening(), { qualifications: [], preferDirectEmployers: true }).ranking!.score);
  });

  it('sorts ranked openings and leaves explicit requirements extraction honest', () => {
    const good = baseOpening();
    const weak = baseOpening({
      id: 'opening-2', employer: 'Beta LLC', channel: 'third-party-board', status: 'unverified',
      pay: undefined, payUnknown: true, postingSnapshot: 'Assistant Controller. Requirements: CPA, SOX audit, ERP migration.',
      requirements: undefined, applicationUrl: 'https://www.linkedin.com/jobs/view/2',
    });
    const close = baseOpening({ id: 'opening-3', employer: 'Closed Co', status: 'closed', skip: true });
    const ranked = rankOpenings([weak, good, close], { qualifications: ['loan analysis'], preferDirectEmployers: true });
    expect(ranked[0].id).toBe('opening-1');
    expect(ranked[ranked.length - 1].id).toBe('opening-3');
    expect(ranked[ranked.length - 1].ranking?.excluded).toBe(true);
    expect(extractRequirements('You will do the work.\nRequirements: CPA, strong Excel skills; SOX experience.')).toEqual(expect.arrayContaining(['CPA', 'strong Excel skills', 'SOX experience']));
  });

  it('applies only the hard deal breakers and fails closed when a hard fact is unknown', () => {
    const filters = editSavedSearch(makeAlexSavedSearch(0), {
      titles: ['Assistant Controller'], dealBreakers: ['titles'], preferences: ['responsibilities', 'locations', 'remoteStates', 'workArrangements', 'hybridLocations', 'employerSizes', 'directEmployers'],
    }, 1);
    expect(dealBreakerCheck(baseOpening(), filters).passes).toBe(true);
    expect(dealBreakerCheck(baseOpening({ title: 'Credit Analyst' }), filters).failures[0]).toContain('Title does not match');

    const payHard = editSavedSearch(filters, { dealBreakers: ['minimumPay'], preferences: ['titles'], minimumPay: 85000 }, 1);
    expect(dealBreakerCheck(baseOpening(), payHard).passes).toBe(true);
    expect(dealBreakerCheck(baseOpening({ pay: undefined, payUnknown: true }), payHard).failures[0]).toContain('Pay is not stated');
    expect(dealBreakerCheck(baseOpening({ pay: { min: 60000, max: 70000, period: 'year' } }), payHard).failures[0]).toContain('below the minimum');

    const placeHard = editSavedSearch(filters, { dealBreakers: ['locations'], preferences: ['titles'], locations: ['Jackson, MS'] }, 1);
    expect(dealBreakerCheck(baseOpening(), placeHard).passes).toBe(true);
    expect(dealBreakerCheck(baseOpening({ location: 'Houston, TX' }), placeHard).passes).toBe(false);

    const remoteHard = editSavedSearch(filters, { dealBreakers: ['workArrangements', 'remoteStates', 'directEmployers'], preferences: ['titles'], workArrangements: ['remote'], remoteStates: ['MS'], preferDirectEmployers: true }, 1);
    expect(dealBreakerCheck(baseOpening(), remoteHard).passes).toBe(true);
    expect(dealBreakerCheck(baseOpening({ remoteEligibleStates: [], location: 'Houston, TX', postingSnapshot: 'On-site in Houston.', channel: 'third-party-board' }), remoteHard).failures.length).toBeGreaterThanOrEqual(3);

    const ageHard = editSavedSearch(filters, { dealBreakers: ['postingAge'], preferences: ['titles'], postingAgeDays: 14 }, 1);
    const now = Date.parse('2026-12-28T00:00:00Z');
    expect(dealBreakerCheck(baseOpening({ datePosted: Date.parse('2026-12-20') }), ageHard, now).passes).toBe(true);
    expect(dealBreakerCheck(baseOpening({ datePosted: Date.parse('2026-11-01') }), ageHard, now).failures[0]).toContain('days old');
    expect(dealBreakerCheck(baseOpening({ datePosted: undefined }), ageHard, now).failures[0]).toContain('Posting date is unknown');

    const sizeHard = editSavedSearch(filters, { dealBreakers: ['employerSizes'], preferences: ['titles'], employerSizes: ['small'] }, 1);
    expect(dealBreakerCheck(baseOpening(), sizeHard).failures[0]).toContain('Employer size is not confirmed');

    const exclusionHard = editSavedSearch(filters, { dealBreakers: ['exclusions'], preferences: ['titles'], exclusions: ['indeed'] }, 1);
    expect(dealBreakerCheck(baseOpening({ postingSnapshot: 'Apply on Indeed. Requirements: Excel.' }), exclusionHard).passes).toBe(false);

    const split = applyDealBreakers([baseOpening(), baseOpening({ title: 'Credit Analyst' })], filters);
    expect(split.passed).toHaveLength(1);
    expect(split.failed).toHaveLength(1);
  });

  it('maps a verified opening to the saved-job record shape', () => {
    const record = openingToJobRecord(baseOpening(), 77);
    expect(record).toMatchObject({
      id: 'opening-1', company: 'Acme Health', title: 'Assistant Controller', applicationUrl: 'https://careers.acmehealth.com/jobs/REQ-42',
      link: 'https://careers.acmehealth.com/jobs/REQ-42', requisitionId: 'REQ-42', status: 'verified-open', channel: 'employer-portal',
      stage: 'saved', notes: '', createdAt: 77, updatedAt: 77,
    });
    expect(record.posting).toContain('loan analysis');
    expect(record.sources).toHaveLength(1);
  });
});
