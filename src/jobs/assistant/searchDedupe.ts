/**
 * Opening deduplication: merge by employer + requisition ID first, then by canonical URL. Similar postings
 * that lack a hard match are flagged for review and never merged silently. Separate openings with similar
 * titles and different requisitions stay separate.
 */
import { isDirectChannel, normalizeEmployer, normalizeTitle } from './sources';
import type { OpeningSourceRef, VerifiedOpening } from './searchTypes';

const clean = (value: string): string => String(value ?? '').replace(/\s+/g, ' ').trim();
const tokens = (value: string): string[] => Array.from(new Set(value.split(' ').filter((word) => word.length > 1)));
const pick = <T>(first: T | undefined, second: T | undefined): T | undefined => (first !== undefined ? first : second);

function overlapRatio(a: string, b: string): number {
  const left = tokens(a);
  const right = tokens(b);
  if (!left.length || !right.length) return 0;
  const common = left.filter((word) => right.includes(word)).length;
  return common / Math.max(left.length, right.length);
}

export interface DedupeMerge {
  keptId: string;
  mergedId: string;
  reason: 'employer+requisition' | 'canonical-url';
}

export interface FuzzyMatch {
  id: string;
  similarToId: string;
  reason: string;
}

export interface DedupeResult {
  openings: VerifiedOpening[];
  merges: DedupeMerge[];
  fuzzy: FuzzyMatch[];
}

const sharedSourceUrl = (a: VerifiedOpening, b: VerifiedOpening): boolean => {
  const urls = new Set(a.sources.map((source) => source.canonicalUrl));
  return b.sources.some((source) => urls.has(source.canonicalUrl));
};

function hardMatchReason(a: VerifiedOpening, b: VerifiedOpening): DedupeMerge['reason'] | null {
  const companyA = normalizeEmployer(a.employer);
  const companyB = normalizeEmployer(b.employer);
  const reqA = clean(a.requisitionId ?? '').toLowerCase();
  const reqB = clean(b.requisitionId ?? '').toLowerCase();
  if (companyA && companyA === companyB && reqA && reqA === reqB) return 'employer+requisition';
  if (a.canonicalApplicationUrl && a.canonicalApplicationUrl === b.canonicalApplicationUrl) return 'canonical-url';
  if (sharedSourceUrl(a, b)) return 'canonical-url';
  return null;
}

function looksSimilar(a: VerifiedOpening, b: VerifiedOpening): boolean {
  const companyA = normalizeEmployer(a.employer);
  const titleA = normalizeTitle(a.title);
  if (!companyA || !titleA) return false;
  const reqA = clean(a.requisitionId ?? '').toLowerCase();
  const reqB = clean(b.requisitionId ?? '').toLowerCase();
  if (reqA && reqB && reqA !== reqB) return false; // different requisitions are separate openings
  const sameCompany = companyA === normalizeEmployer(b.employer) || overlapRatio(companyA, normalizeEmployer(b.employer)) >= 0.6;
  const titleB = normalizeTitle(b.title);
  const similarTitle = titleA === titleB || overlapRatio(titleA, titleB) >= 0.6;
  return sameCompany && similarTitle;
}

function mergeSources(a: OpeningSourceRef[], b: OpeningSourceRef[]): OpeningSourceRef[] {
  const out = a.map((source) => ({ ...source }));
  for (const source of b) {
    const existing = out.find((item) => item.canonicalUrl === source.canonicalUrl);
    if (!existing) {
      out.push({ ...source });
      continue;
    }
    existing.foundAt = Math.min(existing.foundAt, source.foundAt);
    existing.checkedAt = Math.max(existing.checkedAt ?? 0, source.checkedAt ?? 0);
    if (!existing.snippet && source.snippet) existing.snippet = source.snippet;
  }
  return out;
}

function pickSnapshotSource(latest: VerifiedOpening, earliest: VerifiedOpening): VerifiedOpening['snapshotSource'] {
  if (latest.snapshotSource === 'posting-page' || earliest.snapshotSource === 'posting-page') return 'posting-page';
  if (latest.snapshotSource !== 'none') return latest.snapshotSource;
  return earliest.snapshotSource;
}

function maxDefined(a: number | undefined, b: number | undefined): number | undefined {
  if (a === undefined) return b;
  if (b === undefined) return a;
  return Math.max(a, b);
}

interface MergeArgs {
  a: VerifiedOpening;
  b: VerifiedOpening;
  latest: VerifiedOpening;
  earliest: VerifiedOpening;
}

function mergeIdentity({ a, b, latest, earliest }: MergeArgs): Partial<VerifiedOpening> {
  return {
    id: a.id,
    employer: a.employer || b.employer,
    title: a.title || b.title,
    requisitionId: pick(latest.requisitionId, earliest.requisitionId),
    applicationUrl: pick(latest.applicationUrl, earliest.applicationUrl),
    canonicalApplicationUrl: pick(latest.canonicalApplicationUrl, earliest.canonicalApplicationUrl),
    sources: mergeSources(a.sources, b.sources),
    status: latest.status,
    statusReason: latest.statusReason,
    skip: latest.skip && earliest.skip,
    reopenedForReview: a.reopenedForReview || b.reopenedForReview,
    channel: isDirectChannel(latest.channel) ? latest.channel : earliest.channel,
    fuzzyMatch: false,
    reviewNote: undefined,
  };
}

function mergeDetails(latest: VerifiedOpening, earliest: VerifiedOpening): Partial<VerifiedOpening> {
  return {
    location: pick(latest.location, earliest.location),
    remoteEligibleStates: Array.from(new Set([...latest.remoteEligibleStates, ...earliest.remoteEligibleStates])),
    pay: pick(latest.pay, earliest.pay),
    payUnknown: latest.payUnknown && earliest.payUnknown,
    locationRestrictionUnknown: latest.locationRestrictionUnknown && earliest.locationRestrictionUnknown,
    postingSnapshot: latest.postingSnapshot || earliest.postingSnapshot,
    snapshotSource: pickSnapshotSource(latest, earliest),
  };
}

function mergeMeta(latest: VerifiedOpening, earliest: VerifiedOpening): Partial<VerifiedOpening> {
  return {
    dateChecked: maxDefined(latest.dateChecked, earliest.dateChecked),
    datePosted: pick(earliest.datePosted, latest.datePosted),
    requirements: pick(latest.requirements, earliest.requirements),
    niceToHave: pick(latest.niceToHave, earliest.niceToHave),
  };
}

function mergeVerified(a: VerifiedOpening, b: VerifiedOpening): VerifiedOpening {
  const bIsLatest = (b.dateChecked ?? 0) > (a.dateChecked ?? 0);
  const latest = bIsLatest ? b : a;
  const earliest = bIsLatest ? a : b;
  return { ...a, ...b, ...mergeIdentity({ a, b, latest, earliest }), ...mergeDetails(latest, earliest), ...mergeMeta(latest, earliest) };
}

/** Merges duplicate openings (employer + requisition, then canonical URL); flags fuzzy matches for review. */
export function dedupeOpenings(openings: VerifiedOpening[]): DedupeResult {
  const kept: VerifiedOpening[] = [];
  const merges: DedupeMerge[] = [];
  const fuzzy: FuzzyMatch[] = [];
  for (const opening of openings) {
    let merged = false;
    for (let i = 0; i < kept.length; i += 1) {
      const reason = hardMatchReason(kept[i], opening);
      if (!reason) continue;
      merges.push({ keptId: kept[i].id, mergedId: opening.id, reason });
      kept[i] = mergeVerified(kept[i], opening);
      merged = true;
      break;
    }
    if (merged) continue;
    const similar = kept.find((item) => looksSimilar(item, opening));
    let next = opening;
    if (similar) {
      const reason = `Possible duplicate of "${similar.title}" at ${similar.employer}. Check before you apply.`;
      next = { ...opening, fuzzyMatch: true, reviewNote: reason };
      fuzzy.push({ id: opening.id, similarToId: similar.id, reason });
    }
    kept.push(next);
  }
  return { openings: kept, merges, fuzzy };
}

export { clean as cleanText };
