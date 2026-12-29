/**
 * Honest posting-time guidance. Every suggested posting window carries its basis (a benchmark
 * starting point or the owner's own account analytics), its source and date, and the audience,
 * region and time zone it applies to. A generic window is never described as universally "best".
 */

export type TimingBasis = 'benchmark' | 'account-analytics';

export interface TimingSource {
  basis: TimingBasis;
  /** Short human label: "Benchmark starting point" or "Your account analytics". */
  label: string;
  source: string;
  /** When the source was published or updated (ISO date or "provided by the owner"). */
  publishedOrUpdated: string;
  audience: string;
  region: string;
  timezone: string;
  /** Plain caution shown next to the guidance. */
  note: string;
}

export interface TimingOptions {
  timezone?: string;
  region?: string;
  audience?: string;
  /** Account analytics text the owner provided. When present it replaces the benchmark basis. */
  analytics?: string;
}

/** The date the built-in benchmark baseline was last reviewed. */
export const TIMING_BENCHMARK_UPDATED = '2026-12-29';
export const TIMING_BENCHMARK_SOURCE = 'Atlantis platform benchmark baseline (common industry posting-time guides, reviewed against platform guidance)';

/** True when the owner gave real account analytics to prefer over general benchmarks. */
export const hasAccountAnalytics = (analytics?: string | null): boolean =>
  typeof analytics === 'string' && analytics.trim().length >= 3;

/** Picks account analytics when provided, otherwise the labelled benchmark baseline. */
export function resolveTimingSource(platformName: string, options: TimingOptions = {}): TimingSource {
  const timezone = options.timezone?.trim() || 'not set (local time)';
  const region = options.region?.trim() || 'all regions';
  const audience = options.audience?.trim() || 'general audience';
  if (hasAccountAnalytics(options.analytics)) {
    return {
      basis: 'account-analytics',
      label: 'Your account analytics',
      source: `Owner-provided ${platformName} account analytics`,
      publishedOrUpdated: 'provided by the owner (not independently dated)',
      audience, region, timezone,
      note: `Use the owner's own ${platformName} numbers first. These numbers cover ${audience} in ${region} (${timezone}); check that the date range still matches the current audience.`,
    };
  }
  return {
    basis: 'benchmark',
    label: 'Benchmark starting point',
    source: TIMING_BENCHMARK_SOURCE,
    publishedOrUpdated: TIMING_BENCHMARK_UPDATED,
    audience, region, timezone,
    note: `This is a broad benchmark starting point, not account analytics and not a guarantee. It is shown for ${audience} in ${region} (${timezone}); test it for 4-6 weeks against your own ${platformName} analytics and keep what works.`,
  };
}

/** One line naming basis, source, date, audience, region and time zone for a platform. */
export function timingSourceLine(platformName: string, options: TimingOptions = {}): string {
  const t = resolveTimingSource(platformName, options);
  return `Timing basis: ${t.label} — source: ${t.source}; published/updated: ${t.publishedOrUpdated}; audience: ${t.audience}; region: ${t.region}; timezone: ${t.timezone}. ${t.note}`;
}

/** Plain lines for a guide or calendar: source, date, audience, region, time zone, and the caveat. */
export function timingGuidanceLines(platformName: string, options: TimingOptions = {}): string[] {
  const t = resolveTimingSource(platformName, options);
  return [
    timingSourceLine(platformName, options),
    `Prefer account analytics: ${t.basis === 'account-analytics' ? 'using the owner-provided analytics above.' : 'none provided; treat the windows below as benchmark starting points only.'}`,
  ];
}

/** Short badge text for a UI label. */
export const timingBasisLabel = (source: TimingSource): string =>
  source.basis === 'account-analytics' ? 'Your account analytics' : 'Benchmark starting point';

/** Plain-text summary used in CSV source_or_claim cells and tool output headers. */
export function timingReferenceText(platformName: string, options: TimingOptions = {}): string {
  const t = resolveTimingSource(platformName, options);
  return `${t.label}: ${t.source} (${t.publishedOrUpdated}); ${t.audience}; ${t.region}; ${t.timezone}`;
}
