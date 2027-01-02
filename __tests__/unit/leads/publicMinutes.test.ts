/** Client lead search reads public meeting minutes and notices from government and civic sites, and nothing private. */
import { isPublicMeetingHost, leadsFromPublicMeetingResults } from '../../../src/leads/publicLeads';
import { fetchLeadsOnline, publicMeetingQueries } from '../../../src/leads/searchLeads';
import { leadSourceLabel } from '../../../src/leads/runLeadSearch';

const minutesHit = {
  title: 'City Council meeting minutes, 12 January 2027',
  snippet: 'Council approved a new downtown grant and asked for quotes for website redesign.',
  url: 'https://www.cityofleeds.gov/council/minutes/2027-01-12',
};
const socialHit = { title: 'Bookkeeper wanted for my shop', snippet: 'Small bakery in Leeds', url: 'https://www.facebook.com/groups/leeds/posts/123' };

beforeEach(() => {
  global.fetch = jest.fn((url: string) => {
    if (url.includes('reddit.com')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ data: { children: [] } }) } as any);
    if (url.includes('hn.algolia.com')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ hits: [] }) } as any);
    return Promise.resolve({ ok: false, status: 503, text: () => Promise.resolve(''), json: () => Promise.resolve({}) } as any);
  }) as any;
});

describe('public meeting minutes as client leads', () => {
  it('accepts government and civic hosts and refuses other sites', () => {
    expect(isPublicMeetingHost('https://www.cityofleeds.gov/council/minutes')).toBe(true);
    expect(isPublicMeetingHost('https://leeds.legistar.com/Calendar.aspx')).toBe(true);
    expect(isPublicMeetingHost('https://westyorkshire.gov.uk/meetings')).toBe(true);
    expect(isPublicMeetingHost('https://www.facebook.com/groups/leeds/posts/1')).toBe(false);
    expect(isPublicMeetingHost('https://example.com/page')).toBe(false);
    expect(isPublicMeetingHost('not a url')).toBe(false);
  });

  it('keeps a minutes result with its source link and drops pages with no meeting words or non-public hosts', () => {
    const leads = leadsFromPublicMeetingResults([
      minutesHit,
      { title: 'Welcome to the city website', snippet: 'Open hours', url: 'https://www.cityofleeds.gov/' },
      { title: 'City Council minutes', snippet: 'Public meeting', url: 'https://example.com/council/minutes' },
      { title: 'City Council agenda', url: 'https://leeds.civicplus.com/agenda/5' },
      socialHit,
    ]);
    expect(leads).toHaveLength(2);
    expect(leads[0]).toMatchObject({ title: minutesHit.title, url: minutesHit.url, source: 'minutes', place: 'cityofleeds.gov' });
    expect(leads[0].snippet).toContain('website redesign');
    expect(leads[1]).toMatchObject({ source: 'minutes', place: 'leeds.civicplus.com' });
    expect(leadSourceLabel('minutes')).toBe('Public meeting minutes');
  });

  it('asks web search for public minutes when searching for clients, not for jobs', async () => {
    expect(publicMeetingQueries('bookkeeping')[0]).toContain('meeting minutes');
    const webSearch = jest.fn(async (q: string) => (q.includes('meeting minutes') ? [minutesHit, socialHit] : [socialHit]));
    const clients = await fetchLeadsOnline({ query: 'bookkeeping', kind: 'clients', webSearch });
    expect(webSearch.mock.calls.map(([q]) => q).join(' ')).toContain('meeting minutes');
    expect(clients.leads.find((l) => l.source === 'minutes')).toMatchObject({ url: minutesHit.url, title: minutesHit.title });
    expect(clients.leads.find((l) => l.source === 'web')).toMatchObject({ place: 'Facebook' });

    webSearch.mockClear();
    const jobs = await fetchLeadsOnline({ query: 'bookkeeper', kind: 'jobs', webSearch });
    expect(webSearch.mock.calls.map(([q]) => q).join(' ')).not.toContain('meeting minutes');
    expect(jobs.leads.some((l) => l.source === 'minutes')).toBe(false);
  });

  it('reports a failed minutes search without hiding the other public leads', async () => {
    const webSearch = jest.fn(async (q: string) => {
      if (q.includes('meeting minutes')) throw new Error('search offline');
      return [socialHit];
    });
    const result = await fetchLeadsOnline({ query: 'bookkeeping', kind: 'clients', webSearch });
    expect(result.failed).toContain('Web search (public meeting minutes)');
    expect(result.leads.some((l) => l.source === 'web')).toBe(true);
  });
});
