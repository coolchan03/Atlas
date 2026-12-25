import { lookupLaborMarketSources } from '../../../src/roundtable/laborMarketLookup';

const NOW = new Date('2026-12-25T12:00:00Z').getTime();
const REQUEST = {
  posting: 'Data Analyst at Lakeside Health\nPython, SQL, data analysis, reporting and dashboards for weekly reports.',
  location: 'Remote in the US', roleLevel: 'Mid level', industry: 'Healthcare',
  employerUrl: 'https://lakeside.example/jobs/123', consent: true, now: NOW,
};
const jobPage = (date?: string): string => (
  `<html><head><script type="application/ld+json">${JSON.stringify({
    '@type': 'JobPosting', title: 'Data Analyst', ...(date ? { datePosted: date } : {}), hiringOrganization: { name: 'Lakeside Health' },
  })}</script></head><body></body></html>`
);

describe('opt-in live labor-market lookup (F17)', () => {
  it('does nothing without consent and reports why', async () => {
    const search = jest.fn();
    const fetchText = jest.fn();
    const result = await lookupLaborMarketSources({ ...REQUEST, consent: false }, { search, fetchText });
    expect(result.evidence).toEqual([]);
    expect(result.queries).toEqual([]);
    expect(result.failures.join(' ')).toMatch(/Live lookup is off/);
    expect(search).not.toHaveBeenCalled();
    expect(fetchText).not.toHaveBeenCalled();
  });

  it('asks for a posting before any search', async () => {
    const search = jest.fn();
    const result = await lookupLaborMarketSources({ ...REQUEST, posting: 'short' }, { search, fetchText: jest.fn() });
    expect(result.failures[0]).toMatch(/Paste the target job posting/);
    expect(search).not.toHaveBeenCalled();
  });

  it('keeps only dated official and employer pages, skips job boards and undated pages, and reports failures', async () => {
    const search = jest.fn().mockResolvedValue([
      { title: 'BLS outlook', url: 'https://www.bls.gov/ooh/data-analysts.htm', snippet: '' },
      { title: 'Employer job', url: 'https://boards.greenhouse.io/lakeside/jobs/123', snippet: '' },
      { title: 'Indeed copy', url: 'https://www.indeed.com/viewjob?jk=1', snippet: '' },
      { title: 'Undated employer page', url: 'https://lakeside.example/careers/analyst', snippet: '' },
      { title: 'Future job', url: 'https://boards.greenhouse.io/lakeside/jobs/999', snippet: '' },
      { title: 'Duplicate BLS', url: 'https://www.bls.gov/ooh/data-analysts.htm', snippet: '' },
    ]);
    const fetchText = jest.fn(async (url: string) => {
      if (url.includes('bls.gov')) return '<html><head><title>Data analysts</title><meta name="dcterms.modified" content="2026-11-20"></head><body></body></html>';
      if (url.endsWith('/999')) return jobPage('2027-02-01');
      if (url.includes('greenhouse')) return jobPage('2026-12-01');
      return '<html><head><title>Careers</title></head><body>No date</body></html>';
    });
    const result = await lookupLaborMarketSources(REQUEST, { search, fetchText });
    expect(search).toHaveBeenCalledTimes(3);
    expect(search.mock.calls.some(([q]) => String(q).includes('site:bls.gov'))).toBe(true);
    expect(search.mock.calls.some(([q]) => String(q).includes('site:lakeside.example'))).toBe(true);
    expect(result.checkedAt).toBe('2026-12-25');
    expect(result.evidence.map((entry) => entry.date)).toEqual(['2026-11-20', '2026-12-01']);
    expect(result.evidence.map((entry) => entry.credibility)).toEqual(['official', 'employer']);
    expect(result.evidence[1].note).toMatch(/Live check 2026-12-25\.$/);
    expect(fetchText).toHaveBeenCalledTimes(4);
    expect(fetchText.mock.calls.some(([url]) => String(url).includes('indeed'))).toBe(false);
    expect(result.failures.join(' ')).toMatch(/no real date on or before today/);
  });

  it('turns search and fetch errors into visible failures and never invents evidence', async () => {
    const search = jest.fn().mockRejectedValue(new Error('offline'));
    const first = await lookupLaborMarketSources(REQUEST, { search, fetchText: jest.fn() });
    expect(first.evidence).toEqual([]);
    expect(first.failures.join(' ')).toMatch(/Search failed: offline/);
    const second = await lookupLaborMarketSources(REQUEST, {
      search: jest.fn().mockResolvedValue([{ title: 'BLS', url: 'https://www.bls.gov/ooh/data-analysts.htm', snippet: '' }]),
      fetchText: jest.fn().mockRejectedValue(new Error('HTTP 503')),
    });
    expect(second.evidence).toEqual([]);
    expect(second.failures.join(' ')).toMatch(/bls\.gov: HTTP 503/);
  });

  it('caps evidence at five and drops duplicate links', async () => {
    const results = Array.from({ length: 10 }, (_, i) => ({ title: `Job ${i}`, url: `https://boards.greenhouse.io/lakeside/jobs/${i}`, snippet: '' }));
    const fetchText = jest.fn(async () => jobPage('2026-12-01'));
    const result = await lookupLaborMarketSources(
      { ...REQUEST, employerUrl: 'https://boards.greenhouse.io/lakeside' },
      { search: jest.fn().mockResolvedValue([...results, ...results]), fetchText },
    );
    expect(result.evidence).toHaveLength(5);
    expect(fetchText).toHaveBeenCalledTimes(5);
  });
});
