import {
  afterCampaignReview, buildSocialCalendarRows, firstMetricNumber, updateCalendarRow,
} from '../../../src/business/socialCalendar';
import { SOCIAL_CALENDAR_CSV_COLUMNS, calendarRowsToCsv } from '../../../src/business/socialCalendarCsv';
import { sanitizeBusinessProfile, useBusinessProfiles } from '../../../src/business/businessProfile';
import { runBusinessTool } from '../../../src/services/tools/businessTools';
import { buildSocialCalendar } from '../../../src/services/tools/businessPlaybook';

const base = {
  startDate: '2026-04-01', weeks: 2, platforms: 'instagram, linkedin, tiktok', postsPerWeek: 2,
  pillars: ['Tax tips', 'Behind the scenes'], objective: '10 discovery calls', audience: 'Restaurant owners',
  timezone: 'America/Chicago', region: 'US', niche: 'bookkeeping',
};

describe('structured social calendar', () => {
  it('builds exact dated rows with every CSV column and the right weekdays', () => {
    const result = buildSocialCalendarRows(base);
    expect(result.startDate).toBe('2026-04-01');
    expect(result.endDate).toBe('2026-04-14');
    expect(result.weeks).toBe(2);
    expect(result.platforms).toEqual(['Instagram', 'LinkedIn', 'TikTok']);
    expect(result.rows.length).toBeGreaterThanOrEqual(12);
    for (const row of result.rows) {
      expect(Object.keys(row).sort()).toEqual([...SOCIAL_CALENDAR_CSV_COLUMNS].sort());
      expect(row.date >= result.startDate && row.date <= result.endDate).toBe(true);
      expect(new Date(`${row.date}T12:00:00Z`).getUTCDay()).toBe(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].indexOf(row.day));
      expect(row.timezone).toBe('America/Chicago');
      expect(row.audience_segment).toBe('Restaurant owners');
      expect(row.local_time).toMatch(/\d{1,2}:\d{2} (AM|PM)/);
      expect(row.status).toBe('draft');
      expect(row.results_to_review).toBe('');
      expect(row.source_or_claim).toContain('Timing basis: Benchmark starting point');
      expect(row.source_or_claim).toContain('America/Chicago');
    }
    const csv = calendarRowsToCsv(result.rows);
    expect(csv.split('\r\n')[0]).toBe(SOCIAL_CALENDAR_CSV_COLUMNS.join(','));
  });

  it('varies format, hook, caption and call to action by platform instead of cloning one caption', () => {
    const { rows } = buildSocialCalendarRows({ ...base, weeks: 1, postsPerWeek: 1, pillars: ['Tax tips'] });
    const byPlatform = new Map<string, typeof rows>();
    for (const row of rows) byPlatform.set(row.platform, [...(byPlatform.get(row.platform) ?? []), row]);
    expect([...byPlatform.keys()]).toEqual(['Instagram', 'LinkedIn', 'TikTok']);
    const firsts = [...byPlatform.values()].map((list) => list[0]);
    expect(new Set(firsts.map((r) => r.hook)).size).toBe(3);
    expect(new Set(firsts.map((r) => r.caption)).size).toBe(3);
    expect(new Set(firsts.map((r) => r.call_to_action)).size).toBe(3);
    expect(new Set(firsts.map((r) => r.format)).size).toBeGreaterThan(1);
    expect(new Set(firsts.map((r) => r.visual_prompt)).size).toBe(3);
    expect(firsts.find((r) => r.platform === 'TikTok')?.caption).toMatch(/On-screen text/);
    expect(firsts.find((r) => r.platform === 'LinkedIn')?.caption).toMatch(/A pattern we notice/);
    expect(firsts.find((r) => r.platform === 'Instagram')?.hashtags.split(' ').length).toBe(4);
    expect(firsts.find((r) => r.platform === 'LinkedIn')?.hashtags.split(' ').length).toBe(2);
    for (const row of rows) {
      expect(row.funnel_stage).toMatch(/awareness|consideration|conversion/);
      expect(row.content_pillar).toBe('Tax tips');
    }
  });

  it('uses a given brand voice and target audience in the rows, notes and readable calendar', () => {
    const result = buildSocialCalendarRows({ ...base, weeks: 1, postsPerWeek: 1, voice: 'Warm and plain-spoken', audience: 'Independent restaurant owners' });
    expect(result.rows.length).toBeGreaterThan(0);
    for (const row of result.rows) {
      expect(row.audience_segment).toBe('Independent restaurant owners');
      expect(row.source_or_claim).toContain('Brand voice: Warm and plain-spoken');
    }
    expect(result.notes.join(' ')).toContain('Brand voice used for every draft: Warm and plain-spoken. Audience: Independent restaurant owners.');
    const csv = runBusinessTool('business_playbook', { action: 'calendar_csv', start_date: '2026-04-01', weeks: '1', posts_per_week: '1', platform: 'linkedin', niche: 'bookkeeping', audience: 'Restaurant owners', voice: 'Plain-spoken and warm', region: 'US' });
    expect(csv).toContain('Restaurant owners');
    expect(csv).toContain('Brand voice: Plain-spoken and warm');
    const readable = runBusinessTool('business_playbook', { action: 'social_calendar', start_date: '2026-04-01', weeks: '1', platform: 'linkedin', niche: 'bookkeeping', audience: 'Restaurant owners', voice: 'Plain-spoken and warm', region: 'US' });
    expect(readable).toContain('Audience: Restaurant owners.');
    expect(readable).toContain('Brand voice: Plain-spoken and warm. Follow it in every hook, caption and call to action.');
  });

  it('uses saved profile facts as defaults and never puts forbidden claims in the calendar', () => {
    const profile = sanitizeBusinessProfile({
      businessName: 'Example Advisory', serviceArea: 'Austin, Texas', services: ['Tax planning for restaurants'],
      idealClients: ['Restaurants under 20 staff'], goals: ['Book 5 discovery calls'], timezone: 'America/Chicago',
      platforms: ['LinkedIn'], canClaim: 'Flat monthly fee; 12 years of experience.', cannotClaim: 'No guaranteed tax savings.',
      visualDirection: 'Warm real photos in a kitchen', approvedCopy: ['Books done before the 10th.'],
    });
    const result = buildSocialCalendarRows({ startDate: '2026-04-06', weeks: 1, postsPerWeek: 2, profile, region: 'US' });
    expect(result.platforms).toEqual(['LinkedIn']);
    expect(result.rows.length).toBe(2);
    for (const row of result.rows) {
      expect(row.platform).toBe('LinkedIn');
      expect(row.audience_segment).toBe('Restaurants under 20 staff');
      expect(row.timezone).toBe('America/Chicago');
      expect(row.source_or_claim).toContain('Allowed claim from Business Profile: Flat monthly fee; 12 years of experience.');
      expect(row.source_or_claim).toContain('Do not claim: No guaranteed tax savings.');
      expect(row.source_or_claim).toContain('America/Chicago');
      expect(row.visual_prompt).toContain('Warm real photos in a kitchen');
      expect(row.call_to_action.length).toBeGreaterThan(10);
      expect(row.local_time).toMatch(/\d{1,2}:\d{2} (AM|PM)/);
    }
    expect(result.rows.some((row) => row.call_to_action.includes('Book 5 discovery calls'))).toBe(true);

    const readable = buildSocialCalendar({ startDate: '2026-04-06', weeks: 1, postsPerWeek: 1, region: 'US', profile });
    expect(readable).toContain('Allowed claim from Business Profile: Flat monthly fee; 12 years of experience.');
    expect(readable).toContain('Do not claim (Business Profile rule): No guaranteed tax savings.');
    expect(readable).toContain('Visual direction: Warm real photos in a kitchen.');

    // The tool passes the saved profile into the readable calendar too.
    useBusinessProfiles.setState({ byProject: {} });
    useBusinessProfiles.getState().saveProfile('proj-biz', profile);
    const fromTool = runBusinessTool('business_playbook', { action: 'social_calendar', start_date: '2026-04-06', weeks: '1', posts_per_week: '1', region: 'US' }, 'proj-biz');
    expect(fromTool).toContain('Allowed claim from Business Profile: Flat monthly fee; 12 years of experience.');
    expect(fromTool).toContain('Do not claim (Business Profile rule): No guaranteed tax savings.');
    expect(fromTool).toContain('Visual direction: Warm real photos in a kitchen.');
  });

  it('includes seasonal hooks only where they apply to the chosen region and period', () => {
    const us = buildSocialCalendarRows({ startDate: '2026-11-23', endDate: '2026-12-02', platforms: 'facebook', postsPerWeek: 3, region: 'US', audience: 'Local diners' });
    const holidayRows = us.rows.filter((row) => row.source_or_claim.includes('Holiday date:'));
    expect(holidayRows.length).toBeGreaterThan(0);
    expect(holidayRows.map((row) => row.source_or_claim).join(' ')).toMatch(/Black Friday|Giving Tuesday|Thanksgiving/);
    for (const row of holidayRows) expect(row.hook).toContain('Optional seasonal angle:');
    const none = buildSocialCalendarRows({ startDate: '2026-11-23', endDate: '2026-12-02', platforms: 'facebook', postsPerWeek: 3, region: 'US', includeHolidays: false });
    expect(none.rows.some((row) => row.source_or_claim.includes('Holiday date:'))).toBe(false);
    const global = buildSocialCalendarRows({ startDate: '2026-04-01', weeks: 2, platforms: 'linkedin', postsPerWeek: 2, region: 'all' });
    expect(global.rows.every((row) => !/Holiday date: (Black Friday|Giving Tuesday)/.test(row.source_or_claim))).toBe(true);
  });

  it('uses the owner\'s account analytics instead of the benchmark label when given', () => {
    const benchmark = buildSocialCalendarRows({ ...base, weeks: 1, postsPerWeek: 1 });
    expect(benchmark.timing.every((t) => t.basis === 'benchmark')).toBe(true);
    const own = buildSocialCalendarRows({ ...base, weeks: 1, postsPerWeek: 1, analytics: 'LinkedIn posts on Tuesday 8am got the most replies' });
    expect(own.timing.every((t) => t.basis === 'account-analytics')).toBe(true);
    expect(own.rows[0].source_or_claim).toContain('Timing basis: Your account analytics');
    expect(own.notes.join(' ')).toContain('owner-provided account analytics come first');
  });

  it('respects endDate and rejects invalid or oversized ranges and dates', () => {
    const result = buildSocialCalendarRows({ startDate: '2026-04-01', endDate: '2026-04-05', platforms: 'linkedin', postsPerWeek: 3 });
    expect(result.endDate).toBe('2026-04-05');
    expect(result.rows.every((row) => row.date <= '2026-04-05')).toBe(true);
    expect(() => buildSocialCalendarRows({ startDate: 'not-a-date' })).toThrow(/real date/);
    expect(() => buildSocialCalendarRows({ startDate: '2026-04-10', endDate: '2026-04-01' })).toThrow(/on or after/);
    expect(() => buildSocialCalendarRows({ startDate: '2026-01-01', endDate: '2026-12-31' })).toThrow(/12 weeks or less/);
    expect(() => buildSocialCalendarRows({ platforms: 'MySpace' })).toThrow(/Unknown platform/);
    expect(buildSocialCalendarRows({ ...base, weeks: 99 }).weeks).toBe(12);
  });

  it('updates one row without touching the others', () => {
    const { rows } = buildSocialCalendarRows(base);
    const next = updateCalendarRow(rows, 1, { caption: 'New caption' });
    expect(next[1].caption).toBe('New caption');
    expect(next[1].date).toBe(rows[1].date);
    expect(next[0]).toBe(rows[0]);
  });
});

describe('business playbook date validation', () => {
  it('rejects a day that does not exist instead of shifting it', () => {
    expect(() => runBusinessTool('business_playbook', { action: 'social_calendar', start_date: '2026-02-30', platform: 'linkedin' })).toThrow(/real date in YYYY-MM-DD/);
    expect(() => runBusinessTool('business_playbook', { action: 'calendar_csv', end_date: '2026-04-31', platform: 'linkedin' })).toThrow(/real date in YYYY-MM-DD/);
    expect(() => runBusinessTool('business_playbook', { action: 'social_calendar', start_date: '2026-02-28', platform: 'linkedin', weeks: '1' })).not.toThrow();
  });
});

describe('after-campaign review', () => {
  it('asks for the owner\'s numbers when no results are entered', () => {
    const { rows } = buildSocialCalendarRows(base);
    const review = afterCampaignReview(rows);
    expect(review.reviewedRows).toBe(0);
    expect(review.suggestions[0]).toMatch(/No results entered yet/);
    expect(review.suggestions.join(' ')).not.toMatch(/guarantee/i);
  });

  it('compares formats and times using only the owner-entered metrics and promises nothing', () => {
    const rows = buildSocialCalendarRows({ startDate: '2026-04-01', weeks: 1, platforms: 'linkedin', postsPerWeek: 3 }).rows;
    const entries = ['120 saves', '40 saves', '30 saves'];
    expect(rows.length).toBeGreaterThanOrEqual(3);
    const edited = rows.slice(0, 3).map((row, i) => ({ ...row, results_to_review: entries[i] ?? 'no number noted' }));
    expect(firstMetricNumber('120 saves, 8 clicks')).toBe(120);
    expect(firstMetricNumber('1.5k views')).toBe(1500);
    expect(firstMetricNumber('no number')).toBeNull();
    const review = afterCampaignReview(edited);
    expect(review.reviewedRows).toBe(3);
    const text = review.suggestions.join('\n');
    expect(text).toMatch(/your entered numbers were higher for/);
    expect(text).toMatch(/test one variable at a time/);
    expect(text).toMatch(/not a forecast of reach or leads/);
    expect(text).not.toMatch(/guaranteed|will get you/);
  });

  it('handles notes without numbers and equal results honestly', () => {
    const rows = buildSocialCalendarRows({ startDate: '2026-04-01', weeks: 1, platforms: 'instagram', postsPerWeek: 1 }).rows;
    const notes = afterCampaignReview([{ ...rows[0], results_to_review: 'some replies but no numbers' }]);
    expect(notes.suggestions.join(' ')).toMatch(/without a number/);
    const flat = afterCampaignReview(rows.slice(0, 2).map((r) => ({ ...r, results_to_review: '10 saves' })));
    expect(flat.suggestions.join(' ')).toMatch(/do not yet show a clear difference|not a forecast/);
  });
});
