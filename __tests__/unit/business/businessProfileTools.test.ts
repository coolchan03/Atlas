import { runBusinessTool } from '../../../src/services/tools/businessTools';
import { getBusinessProfile, useBusinessProfiles } from '../../../src/business/businessProfile';
import { SOCIAL_CALENDAR_CSV_COLUMNS, hasCalendarCsvHeader } from '../../../src/business/socialCalendarCsv';

beforeEach(() => useBusinessProfiles.setState({ byProject: {} }));

describe('business_playbook profile and CSV actions', () => {
  it('reads the saved profile, lists missing facts and asks for no invention', () => {
    const empty = runBusinessTool('business_playbook', { action: 'profile' }, 'p1');
    expect(empty).toContain('BUSINESS PROFILE (saved source of truth for this Business project):');
    expect(empty).toContain('Not saved yet');
    expect(empty).toContain('Missing facts to ask about only when needed');
    expect(runBusinessTool('business_playbook', { action: 'profile' })).toContain('No project is active');
  });

  it('saves confirmed profile facts from JSON, a patch or named fields and merges them', () => {
    const saved = runBusinessTool('business_playbook', {
      action: 'save_profile',
      profile: JSON.stringify({ businessName: 'Example Advisory', services: ['Tax planning', 'Bookkeeping'], cannotClaim: 'No guaranteed refunds.' }),
      brand_voice: 'Plain English',
      ideal_clients: 'Restaurants under 20 staff\nCafes',
    }, 'p1');
    expect(saved).toContain('Saved the Business Profile for this project.');
    expect(saved).toContain('- Business name: Example Advisory');
    expect(saved).toContain('- Claims not allowed (never make these): No guaranteed refunds.');
    const profile = getBusinessProfile('p1');
    expect(profile.services).toEqual(['Tax planning', 'Bookkeeping']);
    expect(profile.brandVoice).toBe('Plain English');
    expect(profile.idealClients).toEqual(['Restaurants under 20 staff', 'Cafes']);

    runBusinessTool('business_playbook', { action: 'update_profile', patch: '{"tone":"Warm and direct"}' }, 'p1');
    expect(getBusinessProfile('p1').tone).toBe('Warm and direct');
    expect(getBusinessProfile('p1').businessName).toBe('Example Advisory');

    expect(() => runBusinessTool('business_playbook', { action: 'save_profile', profile: 'not json' }, 'p1')).toThrow(/JSON object/);
    expect(() => runBusinessTool('business_playbook', { action: 'save_profile' }, 'p1')).toThrow(/needs Business Profile fields/);
    expect(() => runBusinessTool('business_playbook', { action: 'save_profile', business_name: 'X' })).toThrow(/saved per project/);
  });

  it('returns a valid UTF-8 CSV from calendar_csv with the exact header and profile defaults', () => {
    runBusinessTool('business_playbook', {
      action: 'save_profile',
      business_name: 'Example Advisory', services: ['Tax planning'], ideal_clients: ['Restaurant owners'],
      platforms: ['LinkedIn'], timezone: 'America/Chicago', goals: ['5 discovery calls'],
      can_claim: 'Flat monthly fee; 12 years of experience.', cannot_claim: 'No guaranteed savings.',
    }, 'p1');
    const csv = runBusinessTool('business_playbook', {
      action: 'calendar_csv', start_date: '2026-04-01', weeks: '1', posts_per_week: '2',
      pillars: 'Tax tips, Behind the scenes', audience: 'Restaurant owners', region: 'US',
    }, 'p1');
    expect(hasCalendarCsvHeader(csv)).toBe(true);
    expect(csv.split('\r\n')[0]).toBe(SOCIAL_CALENDAR_CSV_COLUMNS.join(','));
    expect(csv).toContain('LinkedIn');
    expect(csv).toContain('Restaurant owners');
    expect(csv).toContain('America/Chicago');
    expect(csv).toContain('Flat monthly fee; 12 years of experience.');
    expect(csv).not.toContain('Instagram');
    const lines = csv.split('\r\n').filter(Boolean);
    expect(lines.length).toBe(3);

    const custom = runBusinessTool('business_playbook', {
      action: 'export_csv', start_date: '2026-11-24', end_date: '2026-11-25', platform: 'facebook', posts_per_week: '2', region: 'US',
      pillars: 'Holiday hours, "Thank you" note', objective: 'Book holiday catering',
    });
    expect(hasCalendarCsvHeader(custom)).toBe(true);
    // Quotes are doubled inside a quoted CSV cell.
    expect(custom).toContain('""Thank you"" note');
    expect(custom).toContain('Book holiday catering');
    expect(() => runBusinessTool('business_playbook', { action: 'calendar_csv', start_date: '13-13-2026' })).toThrow(/start_date/);
  });

  it('labels social_media timing guidance with source, date, timezone and benchmark status', () => {
    const out = runBusinessTool('business_playbook', { action: 'social_media', platform: 'instagram', timezone: 'America/Chicago', audience: 'Cafe owners' }, 'p1');
    expect(out).toContain('Timing basis: Benchmark starting point');
    expect(out).toContain('published/updated: 2026-12-29');
    expect(out).toContain('audience: Cafe owners');
    expect(out).toContain('timezone: America/Chicago');
    expect(out).toContain('not account analytics and not a guarantee');
    expect(out).toMatch(/Suggested days \(benchmark starting point/);
    expect(out).not.toMatch(/universally best/i);
    runBusinessTool('business_playbook', { action: 'save_profile', analytics_notes: 'Reels on Thursday 6pm got the most saves' }, 'p1');
    const own = runBusinessTool('business_playbook', { action: 'social_media', platform: 'instagram' }, 'p1');
    expect(own).toContain('Timing basis: Your account analytics');
    expect(own).toContain('Owner-provided Instagram account analytics');
  });

  it('mentions the CSV in social_calendar output and the overview', () => {
    const calendar = runBusinessTool('business_playbook', { action: 'social_calendar', platform: 'linkedin', start_date: '2026-04-01', weeks: '1' });
    expect(calendar).toContain('action calendar_csv');
    expect(calendar).toContain('Suggested days (benchmark starting point');
    expect(calendar).toContain('Timing basis: Benchmark starting point');
    const overview = runBusinessTool('business_playbook', { action: 'overview' });
    expect(overview).toContain('calendar_csv');
    expect(overview).toContain('save_profile');
    expect(overview).toContain('profile:');
  });
});
