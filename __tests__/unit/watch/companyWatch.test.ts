import { checkEarnings, checkNews, earningsFilings, findCik, newsFeedUrl, parseNews, type Fetcher } from '../../../src/watch/companyWatch';
import { runCompanyWatchTool } from '../../../src/watch/companyWatchTool';
import { useSchedule } from '../../../src/schedule/store';
import { watcherRows } from '../../../src/watchers/watchers';

const ok = (body: unknown) => ({ ok: true, text: async (): Promise<string> => (typeof body === 'string' ? body : JSON.stringify(body)) });
const submissions = (accessions: string[]) => ({
  filings: { recent: {
    accessionNumber: accessions,
    form: accessions.map((a) => (a.endsWith('1') ? '8-K' : a.endsWith('2') ? '10-Q' : '8-K')),
    items: accessions.map((a) => (a.endsWith('1') ? '2.02,9.01' : a.endsWith('3') ? '5.02' : '')),
    filingDate: accessions.map(() => '2026-10-30'),
    primaryDocument: accessions.map(() => 'doc.htm'),
  } },
});

function sec(accessions: string[]): Fetcher & jest.Mock {
  return jest.fn(async (url: string) => {
    if (url.endsWith('company_tickers.json')) return ok({ 0: { cik_str: 320193, ticker: 'AAPL', title: 'Apple Inc.' } });
    if (url.includes('/submissions/CIK0000320193.json')) return ok(submissions(accessions));
    if (url.endsWith('index.json')) return ok({ directory: { item: [{ name: 'doc.htm' }, { name: 'ex99-1.htm' }] } });
    if (url.endsWith('ex99-1.htm')) return ok('<p>Revenue was <b>$90&nbsp;billion</b></p>');
    if (url.endsWith('doc.htm')) return ok('<html>Quarterly report text</html>');
    return { ok: false, status: 404, text: async (): Promise<string> => '' };
  }) as any;
}

it('finds a company by ticker and refuses an unknown one', async () => {
  await expect(findCik('aapl', sec([]))).resolves.toEqual({ cik: 320193, name: 'Apple Inc.' });
  await expect(findCik('ZZZZ', sec([]))).rejects.toThrow(/No US-listed company/);
  await expect(findCik('320193', jest.fn() as any)).resolves.toEqual({ cik: 320193, name: 'CIK 320193' });
});

it('keeps only results filings: reports and 8-Ks under item 2.02', () => {
  const f = earningsFilings(submissions(['a-1', 'a-2', 'a-3']), 320193);
  expect(f.map((x) => [x.accession, x.form])).toEqual([['a-1', '8-K'], ['a-2', '10-Q']]);
  expect(f[0].url).toBe('https://www.sec.gov/Archives/edgar/data/320193/a1/doc.htm');
  expect(earningsFilings(undefined, 1)).toEqual([]);
});

it('remembers the first check, then writes up a new release from its press release', async () => {
  const ask = jest.fn(async () => 'Revenue $90 billion.');
  const first = await checkEarnings({ ticker: 'AAPL', prompt: '' }, { fetcher: sec(['a-2']), ask });
  expect(first.text).toMatch(/^Now watching Apple Inc\. for results\. The latest is a quarterly report from 2026-10-30/);
  const quiet = await checkEarnings({ ticker: 'AAPL', lastText: first.lastText, prompt: '' }, { fetcher: sec(['a-2']), ask });
  expect(quiet.text).toBeUndefined();
  const fetcher = sec(['b-1', 'a-2']);
  const next = await checkEarnings({ ticker: 'AAPL', lastText: first.lastText, prompt: '' }, { fetcher, ask });
  expect(next.text).toContain('AAPL filed a results release (8-K) on 2026-10-30');
  expect(next.text).toContain('Revenue $90 billion.');
  expect((ask.mock.calls[0] as unknown[])[1]).toContain('Revenue was $90 billion');
  expect(fetcher.mock.calls.some(([u]: [string]) => u.endsWith('company_tickers.json'))).toBe(false);
  expect(JSON.parse(next.lastText).seen).toEqual(['b-1', 'a-2']);
});

const feedItem = ([t, l]: [string, string]) => `<item><title>${t} - Wire</title><link>${l}</link><pubDate>Mon, 14 Dec 2026</pubDate><source url="x">Wire</source></item>`;
const feed = (items: [string, string][]) => `<rss><channel>${items.map(feedItem).join('')}</channel></rss>`;

it('reads a news feed and lists only new stories, with a note', async () => {
  expect(parseNews(feed([['Acme cuts prices &amp; plans', 'https://n.test/1']]))).toEqual([{ title: 'Acme cuts prices & plans', link: 'https://n.test/1', date: 'Mon, 14 Dec 2026', source: 'Wire' }]);
  expect(newsFeedUrl('Acme pricing')).toBe('https://news.google.com/rss/search?q=Acme%20pricing&hl=en-US&gl=US&ceid=US:en');
  const ask = jest.fn(async () => 'The price cut matters.');
  const first = await checkNews({ query: 'Acme', prompt: '' }, { fetcher: async () => ok(feed([['Old', 'https://n.test/0']])), ask });
  expect(first.text).toMatch(/Now watching the news about Acme \(1 recent/);
  const next = await checkNews({ query: 'Acme', lastText: first.lastText, prompt: '' }, { fetcher: async () => ok(feed([['Acme cuts prices', 'https://n.test/1'], ['Old', 'https://n.test/0']])), ask });
  expect(next.text).toBe('The price cut matters.\n\nNew stories about Acme:\n- Acme cuts prices (Wire, Mon, 14 Dec 2026): https://n.test/1');
});

it('the tool saves a watch the Watchers screen lists, and checks its input', () => {
  useSchedule.setState({ tasks: [] });
  expect(runCompanyWatchTool({ kind: 'earnings', company: 'not a ticker!' })).toMatch(/US ticker/);
  expect(runCompanyWatchTool({ kind: 'stocks', company: 'AAPL' })).toMatch(/earnings or news/);
  expect(runCompanyWatchTool({ kind: 'earnings', company: 'aapl', time: '07:30' })).toMatch(/^Watching AAPL's results filings every day at 07:30/);
  expect(runCompanyWatchTool({ kind: 'earnings', company: 'AAPL', time: '25:99' })).toMatch(/time was not clear/);
  expect(runCompanyWatchTool({ kind: 'news', company: 'Acme', focus: 'x'.repeat(700) })).toMatch(/^Watching the news/);
  expect(useSchedule.getState().tasks.every((t) => (t.prompt ?? '').length <= 500)).toBe(true);
  useSchedule.setState({ tasks: [] });
  expect(runCompanyWatchTool({ kind: 'earnings', company: 'aapl', time: '07:30' })).toMatch(/^Watching AAPL's results filings every day at 07:30/);
  runCompanyWatchTool({ kind: 'news', company: 'Acme pricing', repeat: 'weekly' });
  const rows = watcherRows(useSchedule.getState().tasks);
  expect(rows.map((r) => [r.name, r.kind, r.target])).toEqual([['Earnings: AAPL', 'Earnings (SEC filings)', 'AAPL'], ['News: Acme pricing', 'News', 'Acme pricing']]);
});
