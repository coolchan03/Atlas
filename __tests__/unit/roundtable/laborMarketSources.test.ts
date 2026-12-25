import {
  buildLaborMarketQueries, classifyLaborMarketSource, evidenceDateFromValue, hostOf, parseDatedSourcePage, parseHttpUrl,
} from '../../../src/roundtable/laborMarketSources';

const NOW = new Date('2026-12-25T12:00:00Z').getTime();
const SCRIPT_URL = ['javascript', 'alert(1)'].join(':');
const POSTING = 'Data Analyst at Lakeside Health\nPython, SQL, data analysis, reporting and dashboards for weekly reports.';
const jobPostingHtml = (fields: Record<string, unknown>): string => (
  `<html><head><title>Careers</title><script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org', '@type': 'JobPosting', ...fields,
  })}</script></head><body><h1>Data Analyst</h1></body></html>`
);

describe('labor-market source rules (F17)', () => {
  it('classifies official, employer, job-board and unknown links', () => {
    expect(classifyLaborMarketSource('https://www.bls.gov/ooh/')).toBe('official');
    expect(classifyLaborMarketSource('https://careers.lakeside.example/jobs/1', 'https://lakeside.example/jobs/123')).toBe('employer');
    expect(classifyLaborMarketSource('https://boards.greenhouse.io/lakeside/jobs/123')).toBe('employer');
    expect(classifyLaborMarketSource('https://www.indeed.com/viewjob?jk=1')).toBe('job-board');
    expect(classifyLaborMarketSource('https://example.org/blog')).toBe('unknown');
    expect(classifyLaborMarketSource(SCRIPT_URL)).toBe('unknown');
    expect(hostOf('https://www.BLS.gov/ooh/')).toBe('bls.gov');
    expect(parseHttpUrl('ftp://bls.gov')).toBeNull();
  });

  it('builds queries from the role, location, seniority and industry', () => {
    const queries = buildLaborMarketQueries({
      posting: POSTING, location: 'Remote in the US', roleLevel: 'Mid level', industry: 'Healthcare', employerUrl: 'https://lakeside.example/jobs/123',
    });
    expect(queries[0]).toContain('site:bls.gov');
    expect(queries[0]).toContain('Data Analyst');
    expect(queries[0]).toContain('Healthcare');
    expect(queries[0]).toContain('Remote in the US');
    expect(queries[1]).toContain('site:onetonline.org');
    expect(queries[1]).toContain('Mid level');
    expect(queries[2]).toContain('site:lakeside.example');
    expect(queries[2]).toContain('Data Analyst');
    expect(new Set(queries).size).toBe(queries.length);
  });

  it('keeps a dated JobPosting from an employer board and reads employer, location and note', () => {
    const html = jobPostingHtml({
      title: 'Data Analyst', datePosted: '2026-12-01', hiringOrganization: { '@type': 'Organization', name: 'Lakeside Health' },
      jobLocation: { '@type': 'Place', address: { '@type': 'PostalAddress', addressLocality: 'Austin', addressRegion: 'TX', addressCountry: 'US' } },
      description: '<p>Analyze weekly reports with SQL.</p>',
    });
    const entry = parseDatedSourcePage(html, { url: 'https://boards.greenhouse.io/lakeside/jobs/123', now: NOW });
    expect(entry).toMatchObject({ source: 'Lakeside Health', date: '2026-12-01', credibility: 'employer', url: 'https://boards.greenhouse.io/lakeside/jobs/123' });
    expect(entry?.note).toContain('Austin, TX, US');
    expect(entry?.note).toContain('Analyze weekly reports with SQL.');
  });

  it('reads a meta date from an official page when there is no JobPosting JSON-LD', () => {
    const html = '<html><head><title>Occupational outlook</title><meta property="article:modified_time" content="2026-11-20T08:30:00Z"><meta property="og:site_name" content="Bureau of Labor Statistics"></head><body><h1>Data analysts</h1></body></html>';
    const entry = parseDatedSourcePage(html, { url: 'https://www.bls.gov/ooh/data-analysts.htm', now: NOW });
    expect(entry).toMatchObject({ source: 'Bureau of Labor Statistics', date: '2026-11-20', credibility: 'official' });
    expect(entry?.note).toContain('Occupational outlook');
  });

  it('reads a time datetime as the last date fallback', () => {
    const html = '<html><body><time datetime="2026-10-05">October 5, 2026</time></body></html>';
    const entry = parseDatedSourcePage(html, { url: 'https://www.onetonline.org/link/summary/15-2051.00', now: NOW });
    expect(entry).toMatchObject({ date: '2026-10-05', credibility: 'official' });
  });

  it('refuses a page with no date, a future date or a job-board link, and never invents one', () => {
    const undated = '<html><head><title>Data Analyst</title></head><body>Job details</body></html>';
    expect(parseDatedSourcePage(undated, { url: 'https://boards.greenhouse.io/lakeside/jobs/123', now: NOW })).toBeNull();
    const future = jobPostingHtml({ title: 'Data Analyst', datePosted: '2027-01-05' });
    expect(parseDatedSourcePage(future, { url: 'https://boards.greenhouse.io/lakeside/jobs/123', now: NOW })).toBeNull();
    const dated = jobPostingHtml({ title: 'Data Analyst', datePosted: '2026-12-01' });
    expect(parseDatedSourcePage(dated, { url: 'https://www.indeed.com/viewjob?jk=1', now: NOW })).toBeNull();
    expect(parseDatedSourcePage(dated, { url: SCRIPT_URL, now: NOW })).toBeNull();
  });

  it('only accepts ISO dates that are real calendar days and not in the future', () => {
    expect(evidenceDateFromValue('2026-12-01T10:00:00Z', NOW)).toBe('2026-12-01');
    expect(evidenceDateFromValue('2026-02-29', NOW)).toBeNull();
    expect(evidenceDateFromValue('2026-12-26', NOW)).toBeNull();
    expect(evidenceDateFromValue('December 1, 2026', NOW)).toBeNull();
  });

  it('refuses oversized pages before reading them', () => {
    const html = `<html><body>${'<p>x</p>'.repeat(300000)}</body></html>`;
    expect(parseDatedSourcePage(html, { url: 'https://www.bls.gov/ooh/', now: NOW })).toBeNull();
  });
});
