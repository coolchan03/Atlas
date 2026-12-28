/**
 * Lead verification: checks a posting against the employer or authorized portal page (through an injected
 * checker) and records the employer, requisition, application link, source links, date checked, pay when
 * stated and a posting snapshot. A search hit alone stays unverified.
 */
import { canonicalizeUrl, channelForUrl, defaultSourceCatalog, normalizeEmployer, sourceForUrl, type JobSource } from './sources';
import { normalizePay, openingId } from './searchLeadsCore';
import { dedupeOpenings, type DedupeMerge, type FuzzyMatch } from './searchDedupe';
import type {
  OpeningCandidate, OpeningRecord, OpeningSourceRef, PayInfo, PostingStatus, VerifiedOpening,
} from './searchTypes';

const clean = (value: string | undefined): string => String(value ?? '').replace(/\s+/g, ' ').trim();

export interface PostingLink {
  url: string;
  label?: string;
  rel?: string;
}

/** What a posting-page check returns (an injected fetcher supplies this in tests; a live fetcher in production). */
export interface PostingCheckResult {
  status: 'open' | 'closed' | 'withdrawn' | 'unknown';
  finalUrl?: string;
  applicationUrl?: string;
  employer?: string;
  title?: string;
  requisitionId?: string;
  location?: string;
  remoteEligibleStates?: string[];
  pay?: PayInfo | string | number;
  postingText?: string;
  datePosted?: string | number;
  checkedAt?: number;
  requirements?: string[];
  niceToHave?: string[];
  links?: PostingLink[];
}

/** A confirmed submission kept by the app. Used to prevent duplicate applications. */
export interface SubmissionRecord {
  employer: string;
  requisitionId?: string;
  applicationUrl?: string;
  title?: string;
  location?: string;
  submittedAt: number;
  confirmation?: string;
  versions?: Record<string, unknown>;
}

export interface LeadVerificationDeps {
  checkPosting?: (candidate: OpeningCandidate, ctx: { source?: JobSource }) => Promise<PostingCheckResult>;
  submissions?: SubmissionRecord[];
  catalog?: JobSource[];
  now?: () => number;
  candidateReopened?: (candidate: OpeningCandidate) => boolean;
}

/** Persistent duplicate check: employer + requisition first, then the canonical application link. */
export function findPreviousSubmission(
  opening: Pick<VerifiedOpening, 'employer' | 'requisitionId' | 'canonicalApplicationUrl' | 'applicationUrl'>,
  records: SubmissionRecord[] = [],
): SubmissionRecord | undefined {
  const company = normalizeEmployer(opening.employer);
  const req = clean(opening.requisitionId ?? '').toLowerCase();
  const canonical = canonicalizeUrl(opening.canonicalApplicationUrl ?? opening.applicationUrl ?? '');
  return records.find((record) => {
    const recordCompany = normalizeEmployer(record.employer);
    const recordReq = clean(record.requisitionId ?? '').toLowerCase();
    if (company && req && recordCompany === company && recordReq === req) return true;
    const recordUrl = canonicalizeUrl(record.applicationUrl ?? '');
    return !!canonical && !!recordUrl && canonical === recordUrl;
  });
}

function parseDate(value: string | number | undefined): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value !== 'string') return undefined;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? undefined : parsed;
}

interface SourceRefInput {
  url?: string;
  foundAt: number;
  checkedAt?: number;
  snippet?: string;
}

interface SourceRefsArgs {
  candidate: OpeningCandidate;
  check?: PostingCheckResult;
  source?: JobSource;
  at: number;
}

function sourceRefsFor({ candidate, check, source, at }: SourceRefsArgs): OpeningSourceRef[] {
  const refs: OpeningSourceRef[] = [];
  const add = (input: SourceRefInput) => {
    const trimmed = clean(input.url ?? '');
    if (!trimmed || !/^https?:\/\//i.test(trimmed)) return;
    const canonicalUrl = canonicalizeUrl(trimmed);
    const existing = refs.find((ref) => ref.canonicalUrl === canonicalUrl);
    if (existing) {
      existing.checkedAt = input.checkedAt === undefined ? existing.checkedAt : Math.max(existing.checkedAt ?? 0, input.checkedAt);
      if (!existing.snippet && input.snippet) existing.snippet = input.snippet;
      return;
    }
    refs.push({
      ...(source ? { sourceId: source.id, sourceLabel: source.label } : {}),
      url: trimmed, canonicalUrl, foundAt: input.foundAt,
      ...(input.checkedAt === undefined ? {} : { checkedAt: input.checkedAt }),
      ...(input.snippet ? { snippet: input.snippet } : {}),
    });
  };
  const checkedAt = check ? at : undefined;
  add({ url: candidate.sourceUrl ?? candidate.url, foundAt: candidate.foundAt, checkedAt, snippet: candidate.snippet });
  add({ url: candidate.url, foundAt: candidate.foundAt, checkedAt, snippet: candidate.snippet });
  if (check?.finalUrl) add({ url: check.finalUrl, foundAt: candidate.foundAt, checkedAt: at });
  return refs;
}

const isHttp = (url: string | undefined): url is string => !!url && /^https?:\/\//i.test(url);

function pickApplicationUrl(candidate: OpeningCandidate, check: PostingCheckResult | undefined, catalog: JobSource[]): string {
  const links = (check?.links ?? []).map((link) => link.url).filter(isHttp);
  const preferred = links.find((url) => channelForUrl(url, catalog) !== 'third-party-board' && /apply|application|career|job/i.test(url))
    ?? links.find((url) => channelForUrl(url, catalog) !== 'third-party-board');
  const ordered = [check?.applicationUrl, candidate.applicationUrl, preferred, check?.finalUrl, candidate.url];
  return ordered.find(isHttp) ?? candidate.url;
}

interface CheckOutcome {
  check?: PostingCheckResult;
  error?: string;
}

async function runPostingCheck(
  candidate: OpeningCandidate,
  deps: LeadVerificationDeps,
  source: JobSource | undefined,
): Promise<{ hasCheck: boolean; outcome: CheckOutcome }> {
  if (!deps.checkPosting) return { hasCheck: false, outcome: {} };
  try {
    return { hasCheck: true, outcome: { check: await deps.checkPosting(candidate, { source }) } };
  } catch (error) {
    return { hasCheck: true, outcome: { error: error instanceof Error ? error.message : String(error) } };
  }
}

function resolveStatus(hasCheck: boolean, outcome: CheckOutcome): { status: PostingStatus; statusReason?: string } {
  if (!hasCheck) return { status: 'unverified', statusReason: 'The search result was not checked on the employer or portal page.' };
  if (outcome.error) return { status: 'unverified', statusReason: `The posting page could not be checked: ${clean(outcome.error)}` };
  const status = outcome.check?.status ?? 'unknown';
  if (status === 'open') return { status: 'verified-open' };
  if (status === 'closed') return { status: 'closed', statusReason: 'The posting page says this position is closed.' };
  if (status === 'withdrawn') return { status: 'withdrawn', statusReason: 'The posting page says this position was withdrawn.' };
  return { status: 'unverified', statusReason: 'The posting page did not confirm that the position is open.' };
}

function firstText(...values: Array<string | undefined>): string {
  for (const value of values) {
    const text = clean(value);
    if (text) return text;
  }
  return '';
}

function resolveSnapshot(candidate: OpeningCandidate, check: PostingCheckResult | undefined): Pick<VerifiedOpening, 'postingSnapshot' | 'snapshotSource'> {
  const fromPage = clean(check?.postingText ?? '');
  if (fromPage) return { postingSnapshot: fromPage.slice(0, 20000), snapshotSource: 'posting-page' };
  const fromLead = clean(candidate.postingSnapshot ?? candidate.snippet ?? '');
  if (fromLead) return { postingSnapshot: fromLead.slice(0, 20000), snapshotSource: 'search-snippet' };
  return { postingSnapshot: '', snapshotSource: 'none' };
}

function resolveList(value: string[] | undefined): string[] | undefined {
  if (!value?.length) return undefined;
  const items = value.map(clean).filter(Boolean);
  return items.length ? items : undefined;
}

interface BuildOpeningArgs {
  candidate: OpeningCandidate;
  check?: PostingCheckResult;
  status: PostingStatus;
  statusReason?: string;
  source?: JobSource;
  catalog: JobSource[];
  reopened: boolean;
  checkedAtNow: number;
}

function buildOpening(args: BuildOpeningArgs): VerifiedOpening {
  const { candidate, check, status, statusReason, source, catalog, reopened, checkedAtNow } = args;
  const employer = firstText(check?.employer, candidate.employer);
  const title = firstText(check?.title, candidate.title);
  const requisitionId = firstText(check?.requisitionId, candidate.requisitionId) || undefined;
  const applicationUrl = pickApplicationUrl(candidate, check, catalog);
  const canonicalApplicationUrl = canonicalizeUrl(applicationUrl) || undefined;
  const location = firstText(check?.location, candidate.location) || undefined;
  const remoteEligibleStates = (check?.remoteEligibleStates ?? []).map((state) => clean(state).toUpperCase()).filter(Boolean);
  const pay = normalizePay(check?.pay ?? candidate.pay);
  const snapshot = resolveSnapshot(candidate, check);
  const checkedAt = check?.checkedAt ?? (check ? checkedAtNow : undefined);
  return {
    id: openingId(employer, requisitionId, canonicalApplicationUrl ?? canonicalizeUrl(candidate.url)),
    employer,
    title,
    requisitionId,
    applicationUrl,
    canonicalApplicationUrl,
    sources: sourceRefsFor({ candidate, check, source, at: checkedAtNow }),
    status,
    statusReason,
    skip: false,
    reopenedForReview: reopened,
    channel: channelForUrl(applicationUrl, catalog),
    location,
    remoteEligibleStates,
    pay,
    payUnknown: !pay,
    locationRestrictionUnknown: !location && remoteEligibleStates.length === 0,
    ...snapshot,
    dateChecked: checkedAt,
    datePosted: parseDate(check?.datePosted) ?? candidate.datePosted,
    requirements: resolveList(check?.requirements),
    niceToHave: resolveList(check?.niceToHave),
  };
}

const SKIPPED_STATUSES: PostingStatus[] = ['closed', 'withdrawn', 'previously-submitted'];

function markPreviousAndSkip(opening: VerifiedOpening, deps: LeadVerificationDeps): VerifiedOpening {
  const previous = findPreviousSubmission(opening, deps.submissions ?? []);
  if (previous && (opening.status === 'verified-open' || opening.status === 'unverified')) {
    opening.status = 'previously-submitted';
    opening.statusReason = `A confirmed submission is already recorded (${new Date(previous.submittedAt).toISOString().slice(0, 10)}).`;
  }
  if (!SKIPPED_STATUSES.includes(opening.status)) return opening;
  if (opening.reopenedForReview) {
    opening.skip = false;
    opening.statusReason = `${opening.statusReason ?? 'Previously skipped.'} Reopened for review.`;
    return opening;
  }
  opening.skip = true;
  return opening;
}

/** Verifies one lead against the employer/portal page (when a checker is given) and records its evidence. */
export async function verifyOpening(candidate: OpeningCandidate, deps: LeadVerificationDeps = {}): Promise<VerifiedOpening> {
  const now = deps.now ?? (() => Date.now());
  const checkedAtNow = now();
  const catalog = deps.catalog && deps.catalog.length ? deps.catalog : defaultSourceCatalog();
  const source = sourceForUrl(candidate.url, catalog);
  const reopened = candidate.reopenedForReview === true || (deps.candidateReopened?.(candidate) ?? false);
  const { hasCheck, outcome } = await runPostingCheck(candidate, deps, source);
  const resolved = resolveStatus(hasCheck, outcome);
  const opening = buildOpening({
    candidate, check: outcome.check, status: resolved.status, statusReason: resolved.statusReason,
    source, catalog, reopened, checkedAtNow,
  });
  return markPreviousAndSkip(opening, deps);
}

export interface VerifyLeadsResult {
  /** Deduplicated openings that should be shown (closed, withdrawn and previously submitted ones removed). */
  openings: VerifiedOpening[];
  /** Every deduplicated opening, including skipped ones. */
  all: VerifiedOpening[];
  skipped: VerifiedOpening[];
  merges: DedupeMerge[];
  fuzzy: FuzzyMatch[];
}

/** Verifies every lead, merges duplicates and returns ranked-ready openings. */
export async function verifyLeads(candidates: OpeningCandidate[], deps: LeadVerificationDeps = {}): Promise<VerifyLeadsResult> {
  const verified = await Promise.all(candidates.map((candidate) => verifyOpening(candidate, deps)));
  const deduped = dedupeOpenings(verified);
  const all = deduped.openings;
  const skipped = all.filter((opening) => opening.skip);
  return { openings: all.filter((opening) => !opening.skip), all, skipped, merges: deduped.merges, fuzzy: deduped.fuzzy };
}

/** True only when a posting is confirmed open; a lead or unchecked result is never shown as open. */
export const isConfirmedOpen = (opening: VerifiedOpening): boolean => opening.status === 'verified-open' && !opening.skip;

/** Maps a verified opening to the record shape used by the saved-jobs list. */
export function openingToJobRecord(opening: VerifiedOpening, now = Date.now()): OpeningRecord {
  return {
    id: opening.id,
    company: opening.employer,
    title: opening.title,
    posting: opening.postingSnapshot,
    link: opening.applicationUrl ?? opening.sources[0]?.url,
    applicationUrl: opening.applicationUrl,
    requisitionId: opening.requisitionId,
    status: opening.status,
    channel: opening.channel,
    location: opening.location,
    pay: opening.pay,
    payUnknown: opening.payUnknown,
    locationRestrictionUnknown: opening.locationRestrictionUnknown,
    sources: opening.sources,
    dateChecked: opening.dateChecked,
    datePosted: opening.datePosted,
    stage: 'saved',
    notes: '',
    createdAt: now,
    updatedAt: now,
  };
}
