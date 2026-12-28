/**
 * Opening ranking: matched qualifications, gaps, uncertain requirements and a direct link. Nothing is invented:
 * a qualification is matched only when the posting mentions it, and a gap only comes from an explicit requirement.
 */
import { isDirectChannel } from './sources';
import type { RankingReason, RankingResult, VerifiedOpening } from './searchTypes';

export interface CandidateProfile {
  /** Confirmed qualifications and skills. Only these may be shown as matched. */
  qualifications: string[];
  preferredLocations?: string[];
  remoteStates?: string[];
  minimumPay?: number;
  preferDirectEmployers?: boolean;
  exclusions?: string[];
}

const clean = (value: string): string => String(value ?? '').replace(/\s+/g, ' ').trim();

export const normalizeCompare = (value: string): string =>
  value.toLowerCase().replace(/[^a-z0-9\s+#.-]/g, ' ').replace(/\s+/g, ' ').trim();

/** True when the posting text contains the term (case-insensitive, word-bounded for short terms). */
export function postingContains(text: string, term: string): boolean {
  const needle = normalizeCompare(term);
  if (!needle) return false;
  const haystack = normalizeCompare(text);
  if (needle.length <= 3) {
    const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`).test(haystack);
  }
  return haystack.includes(needle);
}

/** True when one confirmed qualification covers a stated requirement (the requirement's words are all present). */
export function confirmedCovers(qualification: string, requirement: string): boolean {
  const qual = normalizeCompare(qualification);
  const req = normalizeCompare(requirement);
  if (!qual || !req) return false;
  if (qual.includes(req) || req.includes(qual)) return true;
  const qualWords = new Set(qual.split(' '));
  const reqWords = req.split(' ').filter((word) => word.length > 2);
  return reqWords.length > 0 && reqWords.every((word) => qualWords.has(word));
}

const GENERIC_REQUIREMENT_WORDS = new Set(['experience', 'skills', 'skill', 'years', 'ability', 'etc', 'including', 'required', 'requirements', 'preferred', 'plus', 'and', 'the', 'with']);

function usefulRequirement(item: string): boolean {
  if (item.length < 3 || item.length > 90) return false;
  return !item.split(' ').every((word) => GENERIC_REQUIREMENT_WORDS.has(word.toLowerCase()));
}

/** Reads explicit requirement items from the posting snapshot when the verification did not supply a list. */
export function extractRequirements(postingText: string): string[] {
  const out: string[] = [];
  for (const line of postingText.split(/\r?\n|(?<=[.!?])\s+/)) {
    if (!/\b(?:requirements?|qualifications?|must[- ]have|required|you have|what you bring)\b/i.test(line)) continue;
    const body = line.replace(/^.*?\b(?:requirements?|qualifications?|must[- ]have|what you bring)\b\s*:?\s*/i, '');
    for (const part of body.split(/[;•·,]/)) {
      const item = clean(part).replace(/^[-*]\s*/, '').replace(/[.]+$/, '');
      if (!usefulRequirement(item)) continue;
      if (out.some((existing) => existing.toLowerCase() === item.toLowerCase())) continue;
      out.push(item);
      if (out.length >= 12) return out;
    }
  }
  return out;
}

function postingRequirements(opening: VerifiedOpening): string[] {
  return opening.requirements?.length ? opening.requirements : extractRequirements(opening.postingSnapshot ?? '');
}

function matchQualifications(qualifications: string[], haystack: string): { matched: string[]; reasons: RankingReason[] } {
  const matched: string[] = [];
  const reasons: RankingReason[] = [];
  for (const qualification of qualifications) {
    if (!postingContains(haystack, qualification)) continue;
    matched.push(qualification);
    reasons.push({ kind: 'match', detail: `Matched qualification: ${qualification} (found in the posting).` });
  }
  return { matched, reasons };
}

function requirementGaps(opening: VerifiedOpening, qualifications: string[]): { gaps: string[]; reasons: RankingReason[] } {
  const gaps: string[] = [];
  const reasons: RankingReason[] = [];
  for (const requirement of postingRequirements(opening)) {
    if (qualifications.some((qualification) => confirmedCovers(qualification, requirement))) continue;
    gaps.push(requirement);
    reasons.push({ kind: 'gap', detail: `Requirement not confirmed in the profile: ${requirement}.` });
  }
  return { gaps, reasons };
}

function preferredUncertain(opening: VerifiedOpening, qualifications: string[]): { uncertain: string[]; reasons: RankingReason[] } {
  const uncertain: string[] = [];
  const reasons: RankingReason[] = [];
  for (const preferred of opening.niceToHave ?? []) {
    if (qualifications.some((qualification) => confirmedCovers(qualification, preferred))) continue;
    uncertain.push(preferred);
    reasons.push({ kind: 'uncertain', detail: `Preferred requirement not confirmed: ${preferred}.` });
  }
  return { uncertain, reasons };
}

const CLOSED_STATUSES: VerifiedOpening['status'][] = ['closed', 'withdrawn', 'previously-submitted'];

function exclusionReasons(opening: VerifiedOpening, profile: CandidateProfile, haystack: string): { excluded: boolean; reasons: RankingReason[] } {
  const reasons: RankingReason[] = [];
  let excluded = !opening.reopenedForReview && CLOSED_STATUSES.includes(opening.status);
  for (const term of (profile.exclusions ?? []).map(clean).filter(Boolean)) {
    if (!postingContains(haystack, term)) continue;
    excluded = true;
    reasons.push({ kind: 'excluded', detail: `Excluded term found: ${term}.` });
  }
  return { excluded, reasons };
}

type PayVerdict = 'unknown' | 'below' | 'partial' | 'meets' | 'incomparable' | 'none';

function payVerdict(opening: VerifiedOpening, minimumPay: number | undefined): PayVerdict {
  if (opening.payUnknown) return 'unknown';
  if (minimumPay === undefined || !opening.pay) return 'none';
  const period = opening.pay.period;
  const comparable = period === 'unknown' || (period === 'hour' ? minimumPay < 200 : minimumPay >= 200);
  if (!comparable) return 'incomparable';
  const top = opening.pay.max ?? opening.pay.min ?? 0;
  const bottom = opening.pay.min ?? opening.pay.max ?? 0;
  if (top < minimumPay) return 'below';
  if (bottom < minimumPay) return 'partial';
  return 'meets';
}

function payRanking(opening: VerifiedOpening, minimumPay: number | undefined): { excluded: boolean; uncertain: string[]; reasons: RankingReason[]; bonus: number } {
  const verdict = payVerdict(opening, minimumPay);
  if (verdict === 'unknown') return { excluded: false, uncertain: ['Pay is not stated.'], reasons: [{ kind: 'uncertain', detail: 'Pay is not stated.' }], bonus: 0 };
  if (verdict === 'below') return { excluded: true, uncertain: [], reasons: [{ kind: 'excluded', detail: `Pay is below the minimum of ${(minimumPay ?? 0).toLocaleString('en-US')}.` }], bonus: 0 };
  if (verdict === 'partial') return { excluded: false, uncertain: ['The stated pay range only partly meets the minimum.'], reasons: [{ kind: 'uncertain', detail: 'The stated pay range only partly meets the minimum.' }], bonus: 0 };
  if (verdict === 'meets') return { excluded: false, uncertain: [], reasons: [{ kind: 'preference', detail: 'The stated pay meets the minimum.' }], bonus: 2 };
  if (verdict === 'incomparable') return { excluded: false, uncertain: ['The pay period differs; the minimum cannot be confirmed.'], reasons: [{ kind: 'uncertain', detail: 'The pay period differs; the minimum cannot be confirmed.' }], bonus: 0 };
  return { excluded: false, uncertain: [], reasons: [], bonus: 0 };
}

function locationFits(opening: VerifiedOpening, profile: CandidateProfile): boolean | undefined {
  const preferred = (profile.preferredLocations ?? []).map(normalizeCompare).filter(Boolean);
  if (!preferred.length || !opening.location) return undefined;
  const place = normalizeCompare(opening.location);
  const remoteOk = (profile.remoteStates ?? []).some((state) => postingContains(opening.location ?? '', state))
    || (opening.remoteEligibleStates ?? []).some((state) => (profile.remoteStates ?? []).includes(state));
  const placeOk = preferred.some((wanted) => place.includes(wanted) || wanted.includes(place));
  return placeOk || remoteOk;
}

function statusAndLocationRanking(opening: VerifiedOpening, profile: CandidateProfile): { uncertain: string[]; reasons: RankingReason[] } {
  const uncertain: string[] = [];
  const reasons: RankingReason[] = [];
  if (opening.locationRestrictionUnknown) {
    uncertain.push('Location restrictions are not confirmed.');
    reasons.push({ kind: 'uncertain', detail: 'Location restrictions are not confirmed.' });
  }
  if (opening.status !== 'verified-open') {
    uncertain.push('The posting status is not verified open.');
    reasons.push({ kind: 'uncertain', detail: 'The posting status is not verified open.' });
  }
  const fits = locationFits(opening, profile);
  if (fits === true) reasons.push({ kind: 'preference', detail: `Location fits: ${opening.location}.` });
  if (fits === false) reasons.push({ kind: 'preference', detail: `Location is outside the preferred places: ${opening.location}.` });
  return { uncertain, reasons };
}

function channelRanking(opening: VerifiedOpening, preferDirect: boolean): { reasons: RankingReason[]; bonus: number } {
  const direct = isDirectChannel(opening.channel);
  const reasons: RankingReason[] = [];
  if (preferDirect && direct) reasons.push({ kind: 'preference', detail: 'Direct employer or authorized portal application.' });
  if (preferDirect && !direct) reasons.push({ kind: 'preference', detail: 'Third-party board link; find the employer portal before applying.' });
  return { reasons, bonus: direct ? 3 : 0 };
}

/**
 * Ranks one opening against confirmed qualifications. Every reason comes from the posting or the profile.
 */
export function rankOpening(opening: VerifiedOpening, profile: CandidateProfile): VerifiedOpening {
  const qualifications = profile.qualifications.map(clean).filter(Boolean);
  const snapshot = opening.postingSnapshot ?? '';
  const haystack = [opening.title, snapshot, ...(opening.requirements ?? []), ...(opening.niceToHave ?? [])].join('\n');
  const match = matchQualifications(qualifications, haystack);
  const gap = requirementGaps(opening, qualifications);
  const preferred = preferredUncertain(opening, qualifications);
  const exclusion = exclusionReasons(opening, profile, haystack);
  const pay = payRanking(opening, profile.minimumPay);
  const place = statusAndLocationRanking(opening, profile);
  const channel = channelRanking(opening, profile.preferDirectEmployers === true);
  const directLink = opening.applicationUrl ?? opening.sources[0]?.url;

  const reasons: RankingReason[] = [...match.reasons, ...gap.reasons, ...preferred.reasons, ...exclusion.reasons, ...pay.reasons, ...place.reasons, ...channel.reasons];
  if (directLink) reasons.push({ kind: 'direct-link', detail: `Direct link: ${directLink}` });
  const uncertain = [...preferred.uncertain, ...pay.uncertain, ...place.uncertain];
  const excluded = exclusion.excluded || pay.excluded;
  const score = match.matched.length * 10 - gap.gaps.length * 3 - uncertain.length - (excluded ? 100 : 0)
    + channel.bonus + (opening.status === 'verified-open' ? 1 : 0) + pay.bonus;
  const ranking: RankingResult = {
    score, matched: match.matched, gaps: gap.gaps, uncertain, reasons,
    ...(directLink ? { directLink } : {}), excluded,
  };
  return { ...opening, ranking };
}

/** Ranks a list of openings with the same profile, excluded ones last, then by score and employer name. */
export function rankOpenings(openings: VerifiedOpening[], profile: CandidateProfile): VerifiedOpening[] {
  return openings
    .map((opening) => rankOpening(opening, profile))
    .sort((a, b) => {
      const excluded = Number(a.ranking?.excluded ?? false) - Number(b.ranking?.excluded ?? false);
      if (excluded !== 0) return excluded;
      const score = (b.ranking?.score ?? 0) - (a.ranking?.score ?? 0);
      if (score !== 0) return score;
      const name = a.employer.localeCompare(b.employer);
      return name !== 0 ? name : a.title.localeCompare(b.title);
    });
}
