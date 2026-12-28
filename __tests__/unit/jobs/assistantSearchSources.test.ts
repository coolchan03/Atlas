import {
  canonicalizeUrl, confirmSources, defaultSourceCatalog, enabledSources, isDirectEmployerSource, isThirdPartyBoardUrl,
  parseSearchHit, setSourceConfirmed, sourceForUrl, sourcesWithDomains,
} from '../../../src/jobs/assistant/sources';

describe('job search sources', () => {
  it('starts every supplied candidate source unconfirmed and keeps the required groups', () => {
    const catalog = defaultSourceCatalog();
    expect(catalog.every((source) => !source.confirmed)).toBe(true);
    expect(enabledSources(catalog)).toEqual([]);
    expect(sourcesWithDomains(catalog)).toEqual([]);
    const domains = catalog.flatMap((source) => source.domains);
    for (const domain of [
      'jobs.ashbyhq.com', 'job-boards.greenhouse.io', 'boards.greenhouse.io', 'jobs.lever.co', 'apply.workable.com',
      'myworkdayjobs.com', 'jobs.smartrecruiters.com', 'icims.com', 'governmentjobs.com', 'usajobs.gov',
      'auditfriendly.co', 'dataanalystjobs.io', 'careerhound.io', 'woodyjobs.com', 'bestpmjobs.com',
      'uiuxjobsboard.com', 'techsalesjobs.org', 'venturecapitalcareers.com', 'nextaijobs.com', 'weloveproduct.co',
    ]) expect(domains).toContain(domain);
    expect(catalog.map((source) => source.group)).toEqual(expect.arrayContaining([
      'direct-employer', 'direct-listing', 'other-platform', 'public-sector', 'lead-board',
    ]));
  });

  it('confirms sources without changing the input catalog', () => {
    const catalog = defaultSourceCatalog();
    const one = setSourceConfirmed(catalog, 'ashby', true);
    expect(catalog.find((source) => source.id === 'ashby')?.confirmed).toBe(false);
    expect(enabledSources(one).map((source) => source.id)).toEqual(['ashby']);
    expect(sourcesWithDomains(one).map((source) => source.id)).toEqual(['ashby']);
    const many = confirmSources(catalog, ['ashby', 'greenhouse-boards', 'usajobs']);
    expect(enabledSources(many).map((source) => source.id)).toEqual(['ashby', 'greenhouse-boards', 'usajobs']);
    expect(setSourceConfirmed(many, 'ashby', false).find((source) => source.id === 'ashby')?.confirmed).toBe(false);
  });

  it('finds the source for a URL, including subdomains, confirmed or not', () => {
    const catalog = defaultSourceCatalog();
    expect(sourceForUrl('https://boards.greenhouse.io/acme/jobs/123', catalog)?.id).toBe('greenhouse-boards');
    expect(sourceForUrl('https://www.usajobs.gov/job/1', catalog)?.id).toBe('usajobs');
    expect(sourceForUrl('https://careers.acmehealth.com/jobs/1', catalog)).toBeUndefined();
    expect(sourceForUrl('not a url', catalog)).toBeUndefined();
  });

  it('canonicalizes links for duplicate checks without losing the requisition query', () => {
    expect(canonicalizeUrl('https://www.Example.com/jobs/123/?utm_source=linkedin&gh_src=abc&req=REQ-42#apply'))
      .toBe('https://example.com/jobs/123?req=REQ-42');
    expect(canonicalizeUrl('http://jobs.lever.co/acme/abc/?lever-source=board')).toBe('https://jobs.lever.co/acme/abc');
    expect(canonicalizeUrl('https://example.com/')).toBe('https://example.com/');
    expect(canonicalizeUrl('not a url')).toBe('not a url');
  });

  it('parses employer and title from search result titles and identifies boards', () => {
    expect(parseSearchHit({ title: 'Assistant Controller - Acme Health | Greenhouse', snippet: '' }))
      .toEqual({ title: 'Assistant Controller', employer: 'Acme Health' });
    expect(parseSearchHit({ title: 'Staff Accountant at Meridian Health', snippet: '' }))
      .toEqual({ title: 'Staff Accountant', employer: 'Meridian Health' });
    expect(parseSearchHit({ title: 'Meridian Health is hiring Internal Auditor', snippet: '' }))
      .toEqual({ employer: 'Meridian Health', title: 'Internal Auditor' });
    expect(parseSearchHit({ title: 'Credit Analyst, Jackson MS', snippet: '' }))
      .toEqual({ title: 'Credit Analyst', employer: 'Jackson MS' });
    expect(parseSearchHit({ title: 'Lonely title', snippet: '' })).toEqual({ title: 'Lonely title', employer: '' });

    expect(isThirdPartyBoardUrl('https://www.linkedin.com/jobs/view/1')).toBe(true);
    expect(isThirdPartyBoardUrl('https://jobs.ashbyhq.com/acme/1')).toBe(false);
    const catalog = defaultSourceCatalog();
    expect(isDirectEmployerSource(catalog.find((source) => source.id === 'ashby'))).toBe(true);
    expect(isDirectEmployerSource(undefined, 'https://careers.acme.com/jobs/1')).toBe(true);
    expect(isDirectEmployerSource(undefined, 'https://www.indeed.com/viewjob?jk=1')).toBe(false);
  });
});
