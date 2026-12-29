import { runCalendarTool } from '../../../src/services/tools/calendarTools';
import { runBusinessTool } from '../../../src/services/tools/businessTools';
import { BUSINESS_GROWTH_REFERENCE, findPlatformPlaybook, PLATFORM_PLAYBOOKS, buildSocialCalendar } from '../../../src/services/tools/businessPlaybook';
import { businessGrowthSkills, SOCIAL_MEDIA_CALENDAR_SKILL } from '../../../src/skills/businessGrowth';

describe('calendar_helper tool', () => {
  it('shows a month grid with exact weekdays and holiday names', () => {
    const out = runCalendarTool('calendar_helper', { action: 'month', year: '2026', month: 'April', region: 'US' });
    expect(out).toContain('April 2026');
    expect(out).toMatch(/Sun\s+Mon\s+Tue\s+Wed\s+Thu\s+Fri\s+Sat/);
    expect(out).toContain('Administrative Professionals Day (Secretary\'s Day)');
    expect(out).toContain('Earth Day');
    expect(out).toContain('2026-04-22 (Wed)');
    expect(out).toContain('Today:');
    const monday = runCalendarTool('calendar_helper', { action: 'month', year: '2024', month: 2, week_start: 'monday' });
    expect(monday).toMatch(/Mon\s+Tue\s+Wed\s+Thu\s+Fri\s+Sat\s+Sun/);
    expect(monday).toContain('(29)');
  });

  it('gives date info, weekdays, date arithmetic and differences without guessing', () => {
    const info = runCalendarTool('calendar_helper', { action: 'date_info', date: '2026-04-22', region: 'US' });
    expect(info).toContain('Wednesday, April 22, 2026');
    expect(info).toContain('Weekday: Wednesday (WED)');
    expect(info).toMatch(/ISO week: 2026-W17/);
    expect(info).toContain('Day of year: 112 of 365');
    expect(info).toContain('Quarter: Q2');
    expect(info).toContain("Administrative Professionals Day (Secretary's Day)");
    expect(runCalendarTool('calendar_helper', { action: 'weekday', date: '2026-01-01' })).toMatch(/Thursday/);
    expect(runCalendarTool('calendar_helper', { action: 'add_days', date: '2024-02-28', days: '2' })).toContain('2024-03-01 (Friday)');
    expect(runCalendarTool('calendar_helper', { action: 'add_days', date: '2026-01-01', days: '-1' })).toContain('2025-12-31 (Wednesday)');
    const diff = runCalendarTool('calendar_helper', { action: 'diff', start: '2026-01-01', end: '2026-03-01' });
    expect(diff).toContain('by 59 days');
    expect(diff).toContain('8 weeks and 3 days');
    expect(diff).toContain('Signed difference (end - start): 59 days');
  });

  it('queries holidays by year, date range, next holiday, text and filters', () => {
    const list = runCalendarTool('calendar_helper', { action: 'holidays', year: '2026', region: 'US', query: 'Secretary' });
    expect(list).toContain('2026-04-22 (Wed)');
    expect(list).toContain("Administrative Professionals Day (Secretary's Day)");
    const range = runCalendarTool('calendar_helper', { action: 'holidays', start: '2026-11-20', end: '2026-12-05', region: 'US' });
    expect(range).toContain('Thanksgiving Day');
    expect(range).toContain('Black Friday');
    expect(range).toContain('Cyber Monday');
    expect(range).toContain('Giving Tuesday');
    const next = runCalendarTool('calendar_helper', { action: 'next_holiday', date: '2026-12-20', count: '2', region: 'US' });
    expect(next).toContain('Christmas Day');
    expect(next).toContain('— in 5 days');
    expect(next).toContain('— in 12 days');
    const search = runCalendarTool('calendar_helper', { action: 'holidays', year: '2026', region: 'US', category: 'fun', query: 'donut' });
    expect(search).toContain('National Donut Day');
    expect(() => runCalendarTool('calendar_helper', { action: 'weekday', date: '2026-02-30' })).toThrow(/real date/);
    expect(() => runCalendarTool('calendar_helper', { action: 'holidays', year: '2026', region: 'Mars' })).toThrow(/Unknown region/);
    expect(() => runCalendarTool('calendar_helper', { action: 'diff', start: '2026-01-01' })).toThrow(/start and end/);
    expect(() => runCalendarTool('calendar_helper', { action: 'explode' })).toThrow(/needs action/);
  });
});

describe('business_playbook tool', () => {
  it('knows posting days, times, cadence and formats for every major platform', () => {
    expect(PLATFORM_PLAYBOOKS.length).toBeGreaterThanOrEqual(10);
    for (const key of ['instagram', 'tiktok', 'facebook', 'linkedin', 'x', 'youtube', 'pinterest', 'threads', 'reddit', 'email', 'google business']) {
      expect(findPlatformPlaybook(key)).toBeDefined();
    }
    const instagram = runBusinessTool('business_playbook', { action: 'social_media', platform: 'instagram' });
    expect(instagram).toContain('## Instagram');
    expect(instagram).toMatch(/Tuesday, Wednesday and Friday/);
    expect(instagram).toMatch(/7-9 AM, 11 AM-1 PM and 7-9 PM/);
    expect(instagram).toMatch(/3-5 feed posts per week/);
    expect(instagram).toMatch(/not guarantees/);
    const all = runBusinessTool('business_playbook', { action: 'social_media' });
    for (const name of ['TikTok', 'Facebook', 'LinkedIn', 'X (Twitter)', 'YouTube', 'Pinterest', 'Threads', 'Reddit', 'Email newsletter', 'Google Business Profile']) {
      expect(all).toContain(`## ${name}`);
    }
    expect(() => runBusinessTool('business_playbook', { action: 'social_media', platform: 'MySpace' })).toThrow(/Unknown platform/);
  });

  it('builds a dated four-week social calendar with holidays and seasonal hooks', () => {
    const out = buildSocialCalendar({ platform: 'instagram, facebook', startDate: '2026-04-01', weeks: 4, niche: 'bookkeeping for restaurants', audience: 'independent restaurant owners', goal: '10 discovery calls' });
    expect(out).toContain('4-week social media content calendar');
    expect(out).toContain('2026-04-01 to 2026-04-28');
    expect(out).toContain('## Instagram');
    expect(out).toContain('## Facebook');
    expect(out).toContain('Week 1 (Apr 1-Apr 7)');
    expect(out).toContain('Week 4');
    expect(out).toContain('Goal: 10 discovery calls');
    expect(out).toContain('independent restaurant owners');
    expect(out).toMatch(/at \d{1,2}:\d{2} (AM|PM) — /);
    expect(out).toContain('Seasonal hooks in this period');
    expect(out).toContain('Administrative Professionals Day');
    expect(out).toMatch(/Apr 2[0-9]|Apr 1[0-9]/);
    expect(out).toContain('verify audience time zone');
    const toolOut = runBusinessTool('business_playbook', { action: 'social_calendar', platform: 'linkedin', start_date: '2026-11-20', weeks: '2', niche: 'CPA firm', region: 'US' });
    expect(toolOut).toContain('## LinkedIn');
    expect(toolOut).toContain('Black Friday');
    expect(toolOut).toContain('Giving Tuesday');
    expect(() => buildSocialCalendar({ startDate: 'not-a-date' })).toThrow(/start_date/);
    expect(() => runBusinessTool('business_playbook', { action: 'social_calendar', weeks: '99' })).not.toThrow();
  });

  it('builds real subreddit and Facebook group search queries and links', () => {
    const out = runBusinessTool('business_playbook', { action: 'find_communities', niche: 'bookkeeping for restaurants', location: 'Austin Texas', platforms: 'reddit, facebook, linkedin' });
    expect(out).toContain('site:reddit.com/r bookkeeping for restaurants');
    expect(out).toContain('site:reddit.com/r bookkeeping for restaurants Austin Texas');
    expect(out).toContain('site:facebook.com/groups bookkeeping for restaurants');
    expect(out).toContain('site:facebook.com/groups "bookkeeping for restaurants" join');
    expect(out).toContain('site:linkedin.com/groups bookkeeping for restaurants');
    expect(out).toContain('https://www.reddit.com/search/?q=');
    expect(out).toContain('https://www.facebook.com/search/groups/?q=');
    expect(out).toContain('https://www.linkedin.com/search/results/groups/?keywords=');
    expect(out).toMatch(/web_search/);
    expect(out).toMatch(/Read the rules/i);
    expect(() => runBusinessTool('business_playbook', { action: 'find_communities' })).toThrow(/niche/);
  });

  it('covers the full business playbooks with concrete steps and cautions', () => {
    const startup = runBusinessTool('business_playbook', { action: 'startup' });
    expect(startup).toMatch(/Define the offer and customer/);
    expect(startup).toMatch(/business bank account/i);
    expect(startup).toMatch(/not legal, tax, accounting or financial advice/i);
    const marketing = runBusinessTool('business_playbook', { action: 'marketing' });
    expect(marketing).toMatch(/Content pillars/);
    expect(marketing).toMatch(/social_calendar/);
    const bookkeeping = runBusinessTool('business_playbook', { action: 'bookkeeping' });
    expect(bookkeeping).toMatch(/Reconcile every bank and card account/);
    const taxes = runBusinessTool('business_playbook', { action: 'taxes' });
    expect(taxes).toMatch(/quarterly estimated/i);
    expect(taxes).toMatch(/not tax advice/i);
    const procurement = runBusinessTool('business_playbook', { action: 'procurement' });
    expect(procurement).toMatch(/three-way match/i);
    const finance = runBusinessTool('business_playbook', { action: 'finance' });
    expect(finance).toMatch(/13 weeks/);
    expect(finance).toMatch(/break-even/i);
    const management = runBusinessTool('business_playbook', { action: 'management' });
    expect(management).toMatch(/decision log/i);
    const planning = runBusinessTool('business_playbook', { action: 'planning' });
    expect(planning).toMatch(/SWOT/);
    expect(planning).toMatch(/OKR/);
    const problems = runBusinessTool('business_playbook', { action: 'problem_solving' });
    expect(problems).toMatch(/5 Whys/);
    expect(problems).toMatch(/decision matrix/i);
    const overview = runBusinessTool('business_playbook', { action: 'overview' });
    expect(overview).toContain('social_calendar');
    expect(overview).toContain('find_communities');
    expect(runBusinessTool('business_playbook', { action: 'something', topic: 'bookkeeping' })).toMatch(/Bookkeeping/);
    expect(() => runBusinessTool('business_playbook', { action: 'unknown_yet' })).toThrow(/Unknown business_playbook action/);
  });

  it('keeps a reusable skill reference with the same platform advice', () => {
    expect(BUSINESS_GROWTH_REFERENCE).toContain('Instagram');
    expect(BUSINESS_GROWTH_REFERENCE).toContain('site:reddit.com/r');
    expect(BUSINESS_GROWTH_REFERENCE).toContain('calendar_helper');
    const skills = businessGrowthSkills();
    expect(skills.map((s) => s.name)).toEqual(expect.arrayContaining(['business-growth', 'social-media-calendar']));
    expect(SOCIAL_MEDIA_CALENDAR_SKILL.body).toMatch(/business_playbook/);
    expect(SOCIAL_MEDIA_CALENDAR_SKILL.body).toMatch(/calendar_helper/);
  });
});
