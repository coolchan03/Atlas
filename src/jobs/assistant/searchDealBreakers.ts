/**
 * Hard deal-breaker checks for saved job searches. Only fields listed in `filters.dealBreakers` are checked;
 * soft preferences never block. An unknown hard fact fails closed with a plain reason.
 */
import { isDirectChannel } from './sources';
import { confirmedCovers, postingContains } from './searchRanking';
import type { SavedSearchFilters, VerifiedOpening } from './searchTypes';

export interface DealBreakerResult {
  passes: boolean;
  failures: string[];
}

type Field = SavedSearchFilters['dealBreakers'][number];
interface CheckContext {
  opening: VerifiedOpening;
  filters: SavedSearchFilters;
  now: number;
  haystack: string;
  saysRemote: boolean;
  saysHybrid: boolean;
  saysOnsite: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function titleFailures(ctx: CheckContext): string[] {
  const { opening, filters } = ctx;
  if (!filters.titles.length) return [];
  const ok = filters.titles.some((title) => postingContains(opening.title, title) || confirmedCovers(opening.title, title));
  return ok ? [] : [`Title does not match the required titles: ${opening.title || '(not stated)'}.`];
}

function responsibilityFailures(ctx: CheckContext): string[] {
  const { filters, haystack } = ctx;
  if (!filters.responsibilities.length) return [];
  if (filters.responsibilities.some((item) => postingContains(haystack, item))) return [];
  return [`Posting does not show the required duties: ${filters.responsibilities.join(', ')}.`];
}

function payFailures(ctx: CheckContext): string[] {
  const { opening, filters } = ctx;
  if (opening.payUnknown || !opening.pay) return ['Pay is not stated; the minimum pay cannot be confirmed.'];
  if (filters.minimumPay === undefined) return [];
  const period = opening.pay.period;
  const comparable = period !== 'unknown' && (period === 'hour' ? filters.minimumPay < 200 : filters.minimumPay >= 200);
  if (!comparable) return ['Pay period is unknown or differs; the minimum pay cannot be confirmed.'];
  const top = opening.pay.max ?? opening.pay.min;
  return top !== undefined && top < filters.minimumPay ? ['Stated pay is below the minimum.'] : [];
}

function arrangementFailures(ctx: CheckContext): string[] {
  const { filters, opening, saysRemote, saysHybrid, saysOnsite } = ctx;
  if (!filters.workArrangements.length) return [];
  const wantsRemote = filters.workArrangements.includes('remote') && saysRemote;
  const wantsHybrid = filters.workArrangements.includes('hybrid')
    && (saysHybrid || filters.hybridLocations.some((place) => !!opening.location && postingContains(opening.location, place)));
  const wantsOnsite = filters.workArrangements.includes('onsite') && (saysOnsite || (!!opening.location && !saysRemote && !saysHybrid));
  if (wantsRemote || wantsHybrid || wantsOnsite) return [];
  return [`Work arrangement is not confirmed as ${filters.workArrangements.join(' or ')}.`];
}

function remoteStateFailures(ctx: CheckContext): string[] {
  const { filters, opening, haystack, saysRemote } = ctx;
  if (!filters.remoteStates.length) return [];
  const ok = filters.remoteStates.some((state) =>
    opening.remoteEligibleStates.includes(state)
    || (!!opening.location && postingContains(opening.location, state))
    || (saysRemote && postingContains(haystack, state)));
  return ok ? [] : [`Remote eligibility in ${filters.remoteStates.join(', ')} is not confirmed.`];
}

function placeFailures(ctx: CheckContext): string[] {
  const { filters, opening } = ctx;
  const places = filters.locations.length ? filters.locations : filters.commutingLocations;
  if (!places.length) return [];
  const where = opening.location ?? '';
  const ok = !!where && places.some((place) => postingContains(where, place) || confirmedCovers(where, place));
  return ok ? [] : [`Location does not match ${places.join(', ')}.`];
}

function hybridFailures(ctx: CheckContext): string[] {
  const { filters, opening, haystack, saysHybrid } = ctx;
  if (!filters.hybridLocations.length) return [];
  const ok = saysHybrid && filters.hybridLocations.some((place) =>
    postingContains(haystack, place) || (!!opening.location && postingContains(opening.location, place)));
  return ok ? [] : [`Hybrid work in ${filters.hybridLocations.join(', ')} is not confirmed.`];
}

const SENIORITY_PATTERNS: Record<string, RegExp> = {
  entry: /\b(?:entry|junior|associate)\b/i,
  mid: /\bmid[- ]level\b/i,
  senior: /\bsenior\b/i,
  lead: /\b(?:lead|manager|supervisor|principal)\b/i,
  executive: /\b(?:director|executive|vp|chief)\b/i,
};

function seniorityFailures(ctx: CheckContext): string[] {
  const { filters, haystack } = ctx;
  if (!filters.seniority.length) return [];
  if (filters.seniority.some((level) => SENIORITY_PATTERNS[level]?.test(haystack))) return [];
  return [`Seniority is not confirmed as ${filters.seniority.join(' or ')}.`];
}

function industryFailures(ctx: CheckContext): string[] {
  const { filters, haystack } = ctx;
  if (!filters.industries.length) return [];
  if (filters.industries.some((industry) => postingContains(haystack, industry))) return [];
  return [`Industry is not confirmed as ${filters.industries.join(' or ')}.`];
}

function exclusionFailures(ctx: CheckContext): string[] {
  const { filters, haystack } = ctx;
  return filters.exclusions.filter((term) => postingContains(haystack, term)).map((term) => `Excluded term found: ${term}.`);
}

function ageFailures(ctx: CheckContext): string[] {
  const { filters, opening, now } = ctx;
  if (filters.postingAgeDays === undefined) return [];
  if (opening.datePosted === undefined) return ['Posting date is unknown; the posting age cannot be confirmed.'];
  const ageDays = Math.floor((now - opening.datePosted) / DAY_MS);
  return ageDays > filters.postingAgeDays ? [`Posting is ${ageDays} days old; the limit is ${filters.postingAgeDays} days.`] : [];
}

function directFailures(ctx: CheckContext): string[] {
  const { filters, opening } = ctx;
  if (!filters.preferDirectEmployers || isDirectChannel(opening.channel)) return [];
  return ['Application link is not the employer or an authorized portal.'];
}

function commutingFailures(ctx: CheckContext): string[] {
  if (ctx.filters.commutingDistanceMiles === undefined || ctx.opening.locationRestrictionUnknown) return [];
  return ['Commute distance cannot be measured from the posting alone; check the distance yourself.'];
}

const CHECKS: Array<{ field: Field; run: (ctx: CheckContext) => string[] }> = [
  { field: 'titles', run: titleFailures },
  { field: 'responsibilities', run: responsibilityFailures },
  { field: 'minimumPay', run: payFailures },
  { field: 'workArrangements', run: arrangementFailures },
  { field: 'remoteStates', run: remoteStateFailures },
  { field: 'locations', run: placeFailures },
  { field: 'hybridLocations', run: hybridFailures },
  { field: 'commutingDistance', run: (ctx) => [...placeFailures(ctx), ...commutingFailures(ctx)] },
  { field: 'seniority', run: seniorityFailures },
  { field: 'employerSizes', run: (ctx) => (ctx.filters.employerSizes.length ? ['Employer size is not confirmed by the posting.'] : []) },
  { field: 'industries', run: industryFailures },
  { field: 'exclusions', run: exclusionFailures },
  { field: 'postingAge', run: ageFailures },
  { field: 'directEmployers', run: directFailures },
];

function contextFor(opening: VerifiedOpening, filters: SavedSearchFilters, now: number): CheckContext {
  const snapshot = opening.postingSnapshot ?? '';
  const haystack = `${opening.title}\n${opening.employer}\n${snapshot}`;
  return {
    opening, filters, now, haystack,
    saysRemote: /\bremote\b|work from home|telecommut/i.test(haystack),
    saysHybrid: /\bhybrid\b/i.test(haystack),
    saysOnsite: /\bon-?site\b|\bin[- ]office\b|\bin person\b/i.test(haystack),
  };
}

/**
 * Checks the saved search's hard limits (`dealBreakers`) against a verified opening. Unknown facts fail a hard
 * limit with a plain reason instead of being assumed. Soft preferences never block here.
 */
export function dealBreakerCheck(opening: VerifiedOpening, filters: SavedSearchFilters, now = Date.now()): DealBreakerResult {
  const ctx = contextFor(opening, filters, now);
  const failures: string[] = [];
  for (const { field, run } of CHECKS) {
    if (!filters.dealBreakers.includes(field)) continue;
    failures.push(...run(ctx));
  }
  return { passes: failures.length === 0, failures };
}

/** Splits ranked openings into those that pass every deal breaker and those that do not, with reasons. */
export function applyDealBreakers(
  openings: VerifiedOpening[],
  filters: SavedSearchFilters,
  now = Date.now(),
): { passed: VerifiedOpening[]; failed: Array<{ opening: VerifiedOpening; failures: string[] }> } {
  const passed: VerifiedOpening[] = [];
  const failed: Array<{ opening: VerifiedOpening; failures: string[] }> = [];
  for (const opening of openings) {
    const result = dealBreakerCheck(opening, filters, now);
    if (result.passes) passed.push(opening);
    else failed.push({ opening, failures: result.failures });
  }
  return { passed, failed };
}
