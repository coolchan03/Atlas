/**
 * The online lead flow: public search across Reddit, Hacker News, Remotive and social search results,
 * saving new leads only once, and turning a lead into a client, prospect or job in the person's lists.
 */
import { fetchLeadsOnline, socialQueries } from '../../../src/leads/searchLeads';
import { createLeadWatch, defaultLeadQuery, formatLeadReport, runLeadSearch } from '../../../src/leads/runLeadSearch';
import { runLeadTool } from '../../../src/leads/leadTool';
import { useLeads } from '../../../src/leads/leadStore';
import { useSchedule } from '../../../src/schedule/store';
import { usePractice } from '../../../src/practice/practiceStore';
import { useJobs } from '../../../src/jobs/jobStore';
import { useOutreach } from '../../../src/outreach/outreachStore';

jest.mock('../../../src/services/tools/webSearchProviders', () => ({ searchWeb: jest.fn(async () => ({ results: [{ title: 'Bookkeeper wanted for my shop', snippet: 'Small bakery in Leeds', url: 'https://www.facebook.com/groups/leeds/posts/123' }] })) }));

const reddit = { data: { children: [{ data: { id: 'r1', title: 'Need a bookkeeper for my trade business', permalink: '/r/smallbusiness/comments/r1/x/', subreddit: 'smallbusiness' } }] } };
const hn = { hits: [{ objectID: 'h1', title: 'Ask HN: Who needs help with bookkeeping?', created_at_i: 10 }] };
const remotive = { jobs: [{ id: 7, title: 'Remote Bookkeeper', company_name: 'Acme Ltd', url: 'https://remotive.com/jobs/7', candidate_required_location: 'Worldwide' }] };
const socialHit = { title: 'Bookkeeper wanted for my shop', snippet: 'Small bakery in Leeds', url: 'https://www.facebook.com/groups/leeds/posts/123' };

function mockFetch() {
  global.fetch = jest.fn((url: string) => {
    if (url.includes('reddit.com')) return Promise.resolve({ ok: true, json: () => Promise.resolve(reddit) } as any);
    if (url.includes('hn.algolia.com')) return Promise.resolve({ ok: true, json: () => Promise.resolve(hn) } as any);
    if (url.includes('remotive.com')) return Promise.resolve({ ok: true, json: () => Promise.resolve(remotive) } as any);
    return Promise.resolve({ ok: false, status: 503, text: () => Promise.resolve(''), json: () => Promise.resolve({}) } as any);
  }) as any;
}

beforeEach(() => {
  useLeads.setState({ byProject: {}, lastCheckedAt: {} });
  useSchedule.setState({ tasks: [] });
  useJobs.setState({ jobs: [] });
  useOutreach.setState({ byProject: {} });
  usePractice.setState({ clients: [], business: '', idealClient: '' });
  mockFetch();
});

describe('online lead search', () => {
  it('asks the web for public Facebook and LinkedIn results, and job boards for jobs', () => {
    expect(socialQueries('bookkeeping', 'clients').map((q) => q.text).join(' ')).toMatch(/site:facebook\.com/);
    expect(socialQueries('bookkeeping', 'clients').map((q) => q.text).join(' ')).toMatch(/site:linkedin\.com/);
    expect(socialQueries('bookkeeper', 'jobs').map((q) => q.text).join(' ')).toMatch(/site:indeed\.com/);
  });

  it('reads every public source and keeps only known social sites from web results', async () => {
    const webSearch = jest.fn(async () => [socialHit, { title: 'Other site', snippet: 'skip', url: 'https://example.com/x' }]);
    const jobs = await fetchLeadsOnline({ query: 'bookkeeping', kind: 'jobs', webSearch });
    expect(jobs.failed).toEqual([]);
    expect(jobs.leads.map((l) => l.source)).toEqual(expect.arrayContaining(['reddit', 'hackernews', 'remotive', 'web']));
    expect(jobs.leads.find((l) => l.source === 'web')).toMatchObject({ place: 'Facebook', title: socialHit.title });
    expect(jobs.leads.some((l) => l.url.includes('example.com'))).toBe(false);
    expect(webSearch).toHaveBeenCalled();
  });

  it('reports a source that could not be read and still returns the other leads', async () => {
    global.fetch = jest.fn((url: string) => {
      if (url.includes('reddit.com')) return Promise.resolve({ ok: true, json: () => Promise.resolve(reddit) } as any);
      return Promise.reject(new Error('offline'));
    }) as any;
    const webSearch = jest.fn(async () => { throw new Error('no search key'); });
    const res = await fetchLeadsOnline({ query: 'bookkeeping', webSearch });
    expect(res.leads).toHaveLength(1);
    expect(res.failed).toEqual(expect.arrayContaining(['Hacker News', 'Web search (Facebook, LinkedIn)']));
  });

  it('saves new leads only once, so a later check knows what is new', async () => {
    const webSearch = jest.fn(async () => [socialHit]);
    const first = await runLeadSearch({ query: 'bookkeeping', kind: 'jobs', webSearch, now: 1000 });
    expect(first.found).toHaveLength(4);
    expect(first.fresh).toHaveLength(4);
    expect(useLeads.getState().lastCheckedAt.device).toBe(1000);
    const second = await runLeadSearch({ query: 'bookkeeping', kind: 'jobs', webSearch, now: 2000 });
    expect(second.found).toHaveLength(4);
    expect(second.fresh).toHaveLength(0);
    const report = formatLeadReport(second);
    expect(report).toContain('No new job leads');
    const withNew = formatLeadReport({ ...first, fresh: [first.fresh.find((l) => l.id === 'reddit-r1')!] });
    expect(withNew).toContain('Found 1 new job leads');
    expect(withNew).toContain('https://www.reddit.com/r/smallbusiness/comments/r1/x/');
  });

  it('keeps leads apart for each project and supports status changes', async () => {
    await runLeadSearch({ query: 'bookkeeping', kind: 'jobs', now: 1 });
    const lead = useLeads.getState().leads('proj-1');
    expect(lead).toEqual([]);
    useLeads.getState().setSavedAs('remotive-7', 'job');
    expect(useLeads.getState().leads().find((l) => l.id === 'remotive-7')).toMatchObject({ status: 'saved', savedAs: 'job' });
    useLeads.getState().setStatus('reddit-r1', 'dismissed');
    useLeads.getState().clearDismissed();
    expect(useLeads.getState().leads().some((l) => l.id === 'reddit-r1')).toBe(false);
  });
});

describe('lead watch and saving a lead', () => {
  it('uses the saved ideal client by default and sets one daily check', () => {
    usePractice.setState({ idealClient: 'trades needing bookkeeping' });
    expect(defaultLeadQuery('clients')).toBe('trades needing bookkeeping');
    const said = createLeadWatch({ kind: 'clients', area: 'leeds' }, { hour: 8, minute: 0 });
    expect(said).toContain('08:00');
    expect(said).toContain('public');
    const task = useSchedule.getState().tasks[0];
    expect(task).toMatchObject({ kind: 'leads', prompt: 'trades needing bookkeeping', repeat: 'daily', lead: { kind: 'clients', area: 'leeds' } });
    const again = createLeadWatch({ kind: 'clients', area: 'leeds' }, { hour: 9, minute: 30 });
    expect(again).toMatch(/already set for 08:00/);
    expect(again).not.toContain('09:30');
    expect(useSchedule.getState().tasks).toHaveLength(1);
    // The same words in another Craigslist area is a different watch.
    expect(createLeadWatch({ kind: 'clients', area: 'york' }, { hour: 9, minute: 30 })).toContain('09:30');
    expect(useSchedule.getState().tasks).toHaveLength(2);
  });

  it('turns a lead into a practice client, a sales prospect or a job', async () => {
    const webSearch = jest.fn(async () => [socialHit]);
    const found = await runLeadSearch({ query: 'bookkeeping', kind: 'clients', webSearch });
    const clientLead = found.found.find((l) => l.source === 'reddit')!;
    const prospectLead = found.found.find((l) => l.source === 'web')!;
    const jobSearch = await runLeadSearch({ query: 'bookkeeping', kind: 'jobs', webSearch });
    const jobLead = jobSearch.found.find((l) => l.source === 'remotive')!;

    const clientMsg = await runLeadTool({ action: 'save', id: clientLead.id, as: 'client', kind: 'clients' });
    expect(clientMsg).toContain('My practice');
    expect(usePractice.getState().getWorkspace(undefined).clients[0]).toMatchObject({ name: clientLead.title, stage: 'lead' });

    const prospectMsg = await runLeadTool({ action: 'save', url: prospectLead.url, as: 'prospect', kind: 'clients' });
    expect(prospectMsg).toContain('Sales outreach');
    expect(useOutreach.getState().getProspects(undefined)[0]).toMatchObject({ source: prospectLead.url });

    const jobMsg = await runLeadTool({ action: 'save', id: jobLead.id, as: 'job', kind: 'jobs' });
    expect(jobMsg).toContain('Job applications');
    expect(useJobs.getState().jobs[0]).toMatchObject({ title: 'Remote Bookkeeper', link: 'https://remotive.com/jobs/7' });
    expect(useLeads.getState().leads().find((l) => l.id === jobLead.id)).toMatchObject({ status: 'saved', savedAs: 'job' });
  });

  it('searches through the tool and lists the leads with their source', async () => {
    const said = await runLeadTool({ action: 'search', query: 'bookkeeping', kind: 'jobs' });
    expect(said).toContain('Found 4 public leads');
    expect(said).toContain('Reddit');
    expect(said).toContain('Hacker News');
    const list = await runLeadTool({ action: 'list' });
    expect(list).toContain('Saved leads');
    const watch = await runLeadTool({ action: 'watch', query: 'bookkeeping', kind: 'clients', time: '09:30' });
    expect(watch).toMatch(/09:30/);
    expect(useSchedule.getState().tasks[0]).toMatchObject({ kind: 'leads', hour: 9, minute: 30 });
  });
});
