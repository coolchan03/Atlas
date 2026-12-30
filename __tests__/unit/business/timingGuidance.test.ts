import {
  TIMING_BENCHMARK_SOURCE, TIMING_BENCHMARK_UPDATED, hasAccountAnalytics, resolveTimingSource,
  timingBasisLabel, timingGuidanceLines, timingSourceLine,
} from '../../../src/business/timingGuidance';

describe('honest posting-time guidance', () => {
  it('labels a benchmark window with source, date, audience, region and time zone', () => {
    expect(hasAccountAnalytics('')).toBe(false);
    expect(hasAccountAnalytics('  ')).toBe(false);
    expect(hasAccountAnalytics('best posts on Tuesday')).toBe(true);
    const source = resolveTimingSource('LinkedIn', { audience: 'B2B founders', region: 'US', timezone: 'America/Chicago' });
    expect(source.basis).toBe('benchmark');
    expect(source.label).toBe('Benchmark starting point');
    expect(source.source).toBe(TIMING_BENCHMARK_SOURCE);
    expect(source.publishedOrUpdated).toBe(TIMING_BENCHMARK_UPDATED);
    expect(source.audience).toBe('B2B founders');
    expect(source.region).toBe('US');
    expect(source.timezone).toBe('America/Chicago');
    expect(source.note).toMatch(/not account analytics and not a guarantee/);
    expect(source.note).not.toMatch(/universally best/i);
    expect(timingBasisLabel(source)).toBe('Benchmark starting point');
  });

  it('prefers the owner\'s account analytics when provided', () => {
    const source = resolveTimingSource('Instagram', { audience: 'Local diners', region: 'US', timezone: 'America/New_York', analytics: 'Reels at 6pm on Thursdays got the most saves' });
    expect(source.basis).toBe('account-analytics');
    expect(source.label).toBe('Your account analytics');
    expect(source.source).toContain('Owner-provided Instagram account analytics');
    expect(source.publishedOrUpdated).toContain('provided by the owner');
    expect(source.audience).toBe('Local diners');
    expect(source.timezone).toBe('America/New_York');
    expect(timingBasisLabel(source)).toBe('Your account analytics');
  });

  it('uses honest defaults when no audience, region or time zone is set', () => {
    const line = timingSourceLine('Facebook');
    expect(line).toContain('Timing basis: Benchmark starting point');
    expect(line).toContain('general audience');
    expect(line).toContain('all regions');
    expect(line).toContain('not set (local time)');
    expect(line).toContain(TIMING_BENCHMARK_UPDATED);
    const lines = timingGuidanceLines('Facebook', { timezone: 'Europe/London' });
    expect(lines[0]).toContain('Europe/London');
    expect(lines[1]).toContain('none provided');
    expect(timingGuidanceLines('Facebook', { analytics: 'Tuesday 9am works' })[1]).toContain('using the owner-provided analytics');
  });
});
