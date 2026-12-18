/**
 * Leads come only from public pages. Reading a result never throws on an unexpected shape.
 */
import { craigslistSearchUrl, leadsFromCraigslist, leadsFromReddit, redditSearchUrl, uniqueLeads } from '../../../src/leads/publicLeads';

describe('public lead sources', () => {
  it('reads Reddit posts with the subreddit and a link to the post', () => {
    const leads = leadsFromReddit({ data: { children: [
      { data: { id: 'abc', title: 'Need a plumber in Leeds', permalink: '/r/leeds/comments/abc/x/', subreddit: 'leeds', created_utc: 1700000000 } },
    ] } });
    expect(leads).toEqual([{ id: 'reddit-abc', title: 'Need a plumber in Leeds', url: 'https://www.reddit.com/r/leeds/comments/abc/x/', source: 'reddit', place: 'r/leeds', postedAt: 1700000000000 }]);
  });

  it('skips Reddit entries that are not posts instead of failing', () => {
    expect(leadsFromReddit({ data: { children: [{ data: {} }, null, { data: { id: 'z', title: 'ok', permalink: '/p' } }] } })).toHaveLength(1);
    expect(leadsFromReddit(null)).toEqual([]);
  });

  it('reads Craigslist result links and keeps the area', () => {
    const html = '<li><a href="https://leeds.craigslist.org/web/d/bike-repair/7712.html" class="x">Bike repair needed</a></li>';
    expect(leadsFromCraigslist(html, 'leeds')).toEqual([{ id: 'craigslist-7712', title: 'Bike repair needed', url: 'https://leeds.craigslist.org/web/d/bike-repair/7712.html', source: 'craigslist', place: 'leeds' }]);
  });

  it('builds search addresses with the query encoded', () => {
    expect(redditSearchUrl('web design')).toContain('q=web%20design');
    expect(craigslistSearchUrl('leeds', 'web design')).toBe('https://leeds.craigslist.org/search/sss?query=web%20design&sort=date');
  });

  it('removes duplicate leads, keeping the first', () => {
    const a = { id: 'reddit-1', title: 'a', url: 'u', source: 'reddit' as const, place: 'r/x' };
    expect(uniqueLeads([a, { ...a, title: 'again' }])).toEqual([a]);
  });
});
