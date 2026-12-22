/**
 * Leads come only from public pages. Reading a result never throws on an unexpected shape.
 */
import { craigslistSearchUrl, leadsFromCraigslist, leadsFromHackerNews, leadsFromReddit, leadsFromRemotive, leadsFromWebResults, platformOf, redditSearchUrl, uniqueLeads } from '../../../src/leads/publicLeads';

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
    expect(uniqueLeads([a, { ...a, id: 'other', url: 'https://www.reddit.com/x/' }, { ...a, id: 'third', url: 'https://www.reddit.com/x/' }])).toHaveLength(2);
  });

  it('reads Hacker News posts and comments with a snippet', () => {
    const leads = leadsFromHackerNews({ hits: [
      { objectID: '1', title: 'Ask HN: Who needs a bookkeeper?', created_at_i: 1700000000 },
      { objectID: '2', comment_text: '<p>Our bakery needs <b>help</b> with the books</p>', story_title: 'Small business thread' },
      { objectID: '3' },
    ] });
    expect(leads).toHaveLength(2);
    expect(leads[0]).toMatchObject({ id: 'hackernews-1', url: 'https://news.ycombinator.com/item?id=1', source: 'hackernews' });
    expect(leads[1].snippet).toBe('Our bakery needs help with the books');
    expect(leadsFromHackerNews(null)).toEqual([]);
  });

  it('reads Remotive job listings and skips incomplete rows', () => {
    const leads = leadsFromRemotive({ jobs: [
      { id: 7, title: 'Remote Bookkeeper', company_name: 'Acme', url: 'https://remotive.com/jobs/7', candidate_required_location: 'Worldwide' },
      { id: 8, title: 'No link' }, null,
    ] });
    expect(leads).toEqual([{ id: 'remotive-7', title: 'Remote Bookkeeper', url: 'https://remotive.com/jobs/7', source: 'remotive', place: 'Acme', snippet: 'Acme · Worldwide' }]);
  });

  it('keeps only public Facebook, LinkedIn and job-site results from web search', () => {
    expect(platformOf('https://www.facebook.com/groups/leeds/posts/1')).toBe('Facebook');
    expect(platformOf('https://example.com/x')).toBeNull();
    const leads = leadsFromWebResults([
      { title: 'Bookkeeper wanted', snippet: 'Small shop', url: 'https://www.facebook.com/groups/1/posts/2' },
      { title: 'Skip me', url: 'https://random-blog.test/post' },
      { title: 'Job', url: 'https://www.linkedin.com/jobs/view/123' },
      { title: 'No link' },
    ], ['Facebook']);
    expect(leads).toHaveLength(1);
    expect(leads[0]).toMatchObject({ title: 'Bookkeeper wanted', source: 'web', place: 'Facebook', snippet: 'Small shop' });
  });
});
