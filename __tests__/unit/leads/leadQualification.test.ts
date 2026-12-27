/** N12: every stored lead carries its source, retrieved date, qualification, dedupe and public-only access scope. */
import { fetchLeadsOnline } from '../../../src/leads/searchLeads';
import { LEAD_ACCESS_SCOPE, useLeads, qualifyLead } from '../../../src/leads/leadStore';
import { runLeadSearch } from '../../../src/leads/runLeadSearch';
import { LEAD_OUTREACH_BOUNDARY, runLeadTool } from '../../../src/leads/leadTool';
import { useOutreach } from '../../../src/outreach/outreachStore';

const reddit = { data: { children: [{ data: { id: 'r1', title: 'Need a bookkeeper for my trade business', permalink: '/r/smallbusiness/comments/r1/x/', subreddit: 'smallbusiness' } }] } };
const hn = { hits: [{ objectID: 'h1', title: 'Ask HN: Who needs help with bookkeeping?', created_at_i: 10 }] };
const socialHit = { title: 'Bookkeeping wanted for my shop', snippet: 'Small bakery in Leeds', url: 'https://www.facebook.com/groups/leeds/posts/123' };

const webSearch = jest.fn(async () => [socialHit]);

beforeEach(() => {
  useLeads.setState({ byProject: {}, lastCheckedAt: {} });
  useOutreach.setState({ byProject: {} });
  webSearch.mockClear();
  global.fetch = jest.fn((url: string) => {
    if (url.includes('reddit.com')) return Promise.resolve({ ok: true, json: () => Promise.resolve(reddit) } as any);
    if (url.includes('hn.algolia.com')) return Promise.resolve({ ok: true, json: () => Promise.resolve(hn) } as any);
    return Promise.resolve({ ok: false, status: 503, text: () => Promise.resolve(''), json: () => Promise.resolve({}) } as any);
  }) as any;
});

describe('lead qualification, scope and duplicate prevention (N12)', () => {
  it('gives every stored lead a source, dates, qualification and public-only access scope', async () => {
    const result = await runLeadSearch({ query: 'bookkeeping', kind: 'clients', webSearch, now: 123456 });
    expect(result.fresh).toHaveLength(3);
    for (const lead of useLeads.getState().leads()) {
      expect(lead.source).toBeTruthy();
      expect(lead.url).toMatch(/^https:/);
      expect(lead.foundAt).toBe(123456);
      expect(lead.retrievedAt).toBe(123456);
      expect(lead.accessScope).toBe(LEAD_ACCESS_SCOPE);
      expect(lead.accessScope).toBe('public-only');
      expect(lead.qualification).toMatchObject({ query: 'bookkeeping', basis: expect.stringMatching(/query-match|source-result/) });
      expect(Array.isArray(lead.qualification.matchedTerms)).toBe(true);
      expect(lead.qualification.score).toBeGreaterThanOrEqual(0);
      expect(lead.qualification.score).toBeLessThanOrEqual(1);
    }
    const matched = useLeads.getState().leads().find((l) => l.source === 'web')!;
    expect(matched.qualification.matchedTerms).toContain('bookkeeping');
    expect(matched.qualification.basis).toBe('query-match');
  });

  it('qualifies a lead from its words and never claims a match when none exist', () => {
    const hit = qualifyLead({ id: 'x', title: 'Remote Bookkeeper', url: 'https://example.com', source: 'remotive', place: 'Acme' }, 'bookkeeper jobs');
    expect(hit).toEqual({ query: 'bookkeeper jobs', matchedTerms: ['bookkeeper'], score: 0.5, basis: 'query-match' });
    const none = qualifyLead({ id: 'y', title: 'Bike repair', url: 'https://example.com/y', source: 'craigslist', place: 'leeds' }, 'bookkeeping');
    expect(none).toMatchObject({ matchedTerms: [], score: 0, basis: 'source-result' });
  });

  it('prevents duplicates by id and by URL form (scheme, www, query text, trailing slash)', async () => {
    const first = await runLeadSearch({ query: 'bookkeeping', kind: 'clients', webSearch, now: 1 });
    expect(first.fresh).toHaveLength(3);
    const again = await runLeadSearch({ query: 'bookkeeping', kind: 'clients', webSearch, now: 2 });
    expect(again.fresh).toHaveLength(0);
    const incoming = [
      { id: 'reddit-r1', title: 'Need a bookkeeper for my trade business', url: 'https://www.reddit.com/r/smallbusiness/comments/r1/x/?utm_source=test', source: 'reddit' as const, place: 'r/smallbusiness' },
      { id: 'web-variant', title: 'Same shop post from another search', url: 'http://facebook.com/groups/leeds/posts/123/#comments', source: 'web' as const, place: 'Facebook' },
      { id: 'fresh-1', title: 'New lead', url: 'https://news.ycombinator.com/item?id=99', source: 'hackernews' as const, place: 'Hacker News', postedAt: 1000 },
    ];
    const fresh = useLeads.getState().ingest(incoming, { query: 'bookkeeping', now: 3 });
    expect(fresh.map((l) => l.id)).toEqual(['fresh-1']);
    expect(useLeads.getState().leads()).toHaveLength(4);
  });

  it('keeps outreach unapproved: saving a prospect never sends a message', async () => {
    expect(LEAD_OUTREACH_BOUNDARY).toBe('drafts-only-no-send');
    await runLeadSearch({ query: 'bookkeeping', kind: 'clients', webSearch, now: 1 });
    const lead = useLeads.getState().leads().find((l) => l.source === 'web')!;
    const message = await runLeadTool({ action: 'save', id: lead.id, as: 'prospect', kind: 'clients' });
    expect(message).toContain('Nothing was sent to this lead');
    expect(message).toContain('Atlantis will not send it without your approval');
    const prospects = useOutreach.getState().getProspects();
    expect(prospects).toHaveLength(1);
    expect(prospects[0]).toMatchObject({ stage: 'new', draft: '', subject: '' });
    expect(prospects[0].notes).toContain('public-only');
  });

  it('says the access scope in the tool result and list output', async () => {
    const found = await runLeadTool({ action: 'search', query: 'bookkeeping', kind: 'clients' });
    expect(found).toContain('Access scope: public and search-indexed sources only');
    expect(found).toContain('No login, no private groups, no contact or outreach was sent');
    expect(found).toContain('Access: public-only');
    const list = await runLeadTool({ action: 'list' });
    expect(list).toContain('access: public-only');
    expect(list).toContain('match:');
  });

  it('reads every public source with access scope derived from public pages only', async () => {
    const result = await fetchLeadsOnline({ query: 'bookkeeping', kind: 'clients', webSearch });
    expect(result.leads.every((l) => l.source !== 'web' || l.place === 'Facebook')).toBe(true);
  });
});
