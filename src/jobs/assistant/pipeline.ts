/**
 * Application pipeline, follow-ups and honest outcome rates (Atlantis job assistant, Part 2 section 6).
 * Pure data: states move only through allowed transitions and "submitted" needs a real confirmation reference.
 * Rates use confirmed submissions in a defined date range and always show the sample size and unresolved items.
 */
import { isRealConfirmationRef } from './submissionChecks';

export type PipelineState =
  | 'found' | 'shortlisted' | 'prepared' | 'awaiting_user' | 'submitted' | 'unconfirmed'
  | 'interview' | 'offer' | 'rejection' | 'withdrawn' | 'closed';

export const PIPELINE_STATES: readonly { id: PipelineState; label: string }[] = [
  { id: 'found', label: 'Found' }, { id: 'shortlisted', label: 'Shortlisted' }, { id: 'prepared', label: 'Prepared' },
  { id: 'awaiting_user', label: 'Awaiting user' }, { id: 'submitted', label: 'Submitted' }, { id: 'unconfirmed', label: 'Submission unconfirmed' },
  { id: 'interview', label: 'Interview' }, { id: 'offer', label: 'Offer' }, { id: 'rejection', label: 'Rejection' },
  { id: 'withdrawn', label: 'Withdrawn' }, { id: 'closed', label: 'Closed' },
];
export const PIPELINE_DAY = 24 * 60 * 60 * 1000;

export interface PipelineItem {
  id: string;
  jobId: string;
  employer: string;
  title: string;
  requisitionId?: string;
  source: string;
  resumeVersion: string;
  state: PipelineState;
  foundAt: number;
  updatedAt: number;
  submittedAt?: number;
  confirmedAt?: number;
  respondedAt?: number;
  interviewAt?: number;
  confirmationRef?: string;
  reopenedForReview?: boolean;
}
export interface TransitionOptions { at: number; confirmationRef?: string; submittedAt?: number; interviewAt?: number; respondedAt?: number; reopenedForReview?: boolean }
export type TransitionResult = { ok: true; item: PipelineItem } | { ok: false; reason: string };

const NEXT: Record<PipelineState, PipelineState[]> = {
  found: ['shortlisted', 'closed'],
  shortlisted: ['prepared', 'closed'],
  prepared: ['awaiting_user', 'closed'],
  awaiting_user: ['prepared', 'submitted', 'unconfirmed', 'closed'],
  submitted: ['interview', 'offer', 'rejection', 'withdrawn', 'closed'],
  unconfirmed: ['submitted', 'withdrawn', 'closed'],
  interview: ['offer', 'rejection', 'withdrawn', 'closed'],
  offer: ['withdrawn', 'closed'],
  rejection: ['closed'],
  withdrawn: ['closed'],
  closed: ['shortlisted'],
};

function submittedTransition(base: PipelineItem, item: PipelineItem, options: TransitionOptions): TransitionResult {
  const ref = options.confirmationRef ?? item.confirmationRef;
  if (!isRealConfirmationRef(ref)) return { ok: false, reason: 'Submitted needs a real confirmation reference from the site (not a placeholder).' };
  return { ok: true, item: { ...base, confirmationRef: String(ref).trim(), submittedAt: options.submittedAt ?? item.submittedAt ?? options.at, confirmedAt: options.at } };
}

function responseTransition(input: { base: PipelineItem; item: PipelineItem; next: PipelineState; options: TransitionOptions }): TransitionResult {
  const { base, item, next, options } = input;
  if (!isRealConfirmationRef(item.confirmationRef) || item.submittedAt === undefined) {
    return { ok: false, reason: 'A response needs a confirmed submission first. Reconcile an unconfirmed submission before recording the next state.' };
  }
  if (next === 'offer' && item.state !== 'interview') return { ok: false, reason: 'An offer follows an interview in this pipeline.' };
  return {
    ok: true,
    item: {
      ...base,
      respondedAt: options.respondedAt ?? base.respondedAt ?? options.at,
      ...(next === 'interview' ? { interviewAt: options.interviewAt ?? item.interviewAt } : {}),
    },
  };
}

/** Moves one pipeline item. Refuses invalid jumps, stale evidence and a confirmation without a real reference. */
export function transitionPipelineItem(item: PipelineItem, next: PipelineState, options: TransitionOptions): TransitionResult {
  if (!NEXT[item.state].includes(next)) return { ok: false, reason: `Cannot move from ${item.state} to ${next}.` };
  if (item.state === 'closed' && !(options.reopenedForReview ?? item.reopenedForReview)) {
    return { ok: false, reason: 'A closed application reopens only for review, as an explicit choice.' };
  }
  const base: PipelineItem = { ...item, state: next, updatedAt: options.at };
  if (next === 'submitted') return submittedTransition(base, item, options);
  if (next === 'unconfirmed') return { ok: true, item: { ...base, submittedAt: undefined, confirmationRef: undefined } };
  if (next === 'interview' || next === 'offer' || next === 'rejection') return responseTransition({ base, item, next, options });
  return { ok: true, item: base };
}

export interface ReminderOptions { preparedDays?: number; submittedDays?: number; interviewSoonDays?: number }
export interface PipelineReminder { id: string; itemId: string; kind: 'finish_application' | 'follow_up' | 'unconfirmed' | 'interview_soon'; dueAt: number; text: string }

/** Follow-up reminders for unfinished, unconfirmed and quiet applications, plus upcoming interviews. */
export function pipelineReminders(items: PipelineItem[], now: number, options: ReminderOptions = {}): PipelineReminder[] {
  const preparedDays = options.preparedDays ?? 3;
  const submittedDays = options.submittedDays ?? 7;
  const interviewSoonDays = options.interviewSoonDays ?? 2;
  const out: PipelineReminder[] = [];
  for (const item of items) {
    const who = `${item.title} at ${item.employer}`;
    if (item.state === 'prepared' || item.state === 'awaiting_user') {
      const dueAt = item.updatedAt + preparedDays * PIPELINE_DAY;
      if (now >= dueAt) out.push({ id: `${item.id}:finish`, itemId: item.id, kind: 'finish_application', dueAt, text: `Finish and send the application for ${who}.` });
    }
    if (item.state === 'unconfirmed') {
      out.push({ id: `${item.id}:unconfirmed`, itemId: item.id, kind: 'unconfirmed', dueAt: item.updatedAt, text: `Submission unconfirmed for ${who}. Check the portal and reconcile. Do not submit again.` });
    }
    if (item.state === 'submitted' && item.submittedAt !== undefined) {
      const dueAt = item.submittedAt + submittedDays * PIPELINE_DAY;
      if (now >= dueAt && item.respondedAt === undefined) out.push({ id: `${item.id}:follow`, itemId: item.id, kind: 'follow_up', dueAt, text: `Follow up on ${who}: a week or more has passed without a reply.` });
    }
    if (item.state === 'interview' && item.interviewAt !== undefined && item.interviewAt >= now && item.interviewAt - now <= interviewSoonDays * PIPELINE_DAY) {
      out.push({ id: `${item.id}:interview`, itemId: item.id, kind: 'interview_soon', dueAt: Math.max(now, item.interviewAt - PIPELINE_DAY), text: `Interview with ${item.employer} for ${item.title} is coming up. Open the saved submission and practise.` });
    }
  }
  return out.sort((a, b) => a.dueAt - b.dueAt);
}

export interface PipelineCounts { total: number; bySource: Record<string, number>; byTitle: Record<string, number>; byResumeVersion: Record<string, number> }

const addCount = (target: Record<string, number>, key: string | undefined) => {
  const name = (key ?? '').trim() || 'unknown';
  target[name] = (target[name] ?? 0) + 1;
};

/** Counts by source, title and resume version. */
export function pipelineCounts(items: PipelineItem[]): PipelineCounts {
  const counts: PipelineCounts = { total: items.length, bySource: {}, byTitle: {}, byResumeVersion: {} };
  for (const item of items) {
    addCount(counts.bySource, item.source);
    addCount(counts.byTitle, item.title);
    addCount(counts.byResumeVersion, item.resumeVersion);
  }
  return counts;
}

export interface PipelineDateRange { from: number; to: number }
export interface SourceStats { key: string; confirmed: number; responses: number; interviews: number }
export interface UnresolvedItem { id: string; employer: string; title: string; state: PipelineState; reason: string }
export interface PipelineStats {
  range: PipelineDateRange;
  sampleSize: number;
  responses: number;
  interviews: number;
  offers: number;
  responseRate: number | null;
  interviewRate: number | null;
  unconfirmed: number;
  unresolved: UnresolvedItem[];
  bySource: SourceStats[];
}

const confirmedAtOf = (item: PipelineItem): number | undefined => (item.confirmedAt ?? item.submittedAt);
export const isConfirmedInRange = (item: PipelineItem, range: PipelineDateRange): boolean => {
  const at = confirmedAtOf(item);
  return isRealConfirmationRef(item.confirmationRef) && item.submittedAt !== undefined && at !== undefined && at >= range.from && at <= range.to
    && item.state !== 'unconfirmed' && item.state !== 'found' && item.state !== 'shortlisted' && item.state !== 'prepared' && item.state !== 'awaiting_user';
};

/** Response and interview rates from confirmed submissions only, with sample size and unresolved work shown. */
export function responseAndInterviewStats(items: PipelineItem[], range: PipelineDateRange): PipelineStats {
  const confirmed = items.filter((item) => isConfirmedInRange(item, range));
  const hasResponse = (item: PipelineItem): boolean => item.respondedAt !== undefined || item.state === 'interview' || item.state === 'offer' || item.state === 'rejection';
  const hasInterview = (item: PipelineItem): boolean => item.interviewAt !== undefined || item.state === 'interview' || item.state === 'offer';
  const responses = confirmed.filter(hasResponse).length;
  const interviews = confirmed.filter(hasInterview).length;
  const offers = confirmed.filter((item) => item.state === 'offer').length;
  const unconfirmed = items.filter((item) => item.state === 'unconfirmed');
  const awaiting = confirmed.filter((item) => item.state === 'submitted' && !hasResponse(item));
  const unresolved: UnresolvedItem[] = [
    ...unconfirmed.map((item) => ({ id: item.id, employer: item.employer, title: item.title, state: item.state, reason: 'Submission unconfirmed; check the portal and reconcile.' })),
    ...awaiting.map((item) => ({ id: item.id, employer: item.employer, title: item.title, state: item.state, reason: 'Confirmed submission, no response recorded yet.' })),
  ];
  const sources = new Map<string, SourceStats>();
  for (const item of confirmed) {
    const key = (item.source || 'unknown').trim() || 'unknown';
    const entry = sources.get(key) ?? { key, confirmed: 0, responses: 0, interviews: 0 };
    entry.confirmed += 1;
    if (hasResponse(item)) entry.responses += 1;
    if (hasInterview(item)) entry.interviews += 1;
    sources.set(key, entry);
  }
  const sampleSize = confirmed.length;
  return {
    range, sampleSize, responses, interviews, offers,
    responseRate: sampleSize ? responses / sampleSize : null,
    interviewRate: sampleSize ? interviews / sampleSize : null,
    unconfirmed: unconfirmed.length, unresolved,
    bySource: [...sources.values()].sort((a, b) => a.key.localeCompare(b.key)),
  };
}

/** Patterns are suggestions for review only. Small samples are called out and never turned into orders. */
export function patternsAsSuggestions(stats: PipelineStats): string[] {
  if (stats.sampleSize === 0) return ['No confirmed submissions in this date range. Rates are unavailable; nothing is suggested.'];
  const out: string[] = [];
  if (stats.sampleSize < 5) out.push(`Sample size is small (N=${stats.sampleSize}). Treat every pattern below as a suggestion for review, not a conclusion.`);
  const ranked = stats.bySource.filter((source) => source.confirmed >= 3 && source.responses > 0)
    .sort((a, b) => (b.responses / b.confirmed) - (a.responses / a.confirmed));
  const best = ranked[0];
  if (best && stats.responseRate !== null && best.responses / best.confirmed > stats.responseRate) {
    out.push(`Source "${best.key}" shows a higher response rate (${best.responses}/${best.confirmed}) than the overall sample. Review this with its small sample; do not change your search only because of it.`);
  }
  if (stats.unconfirmed > 0) out.push(`${stats.unconfirmed} submission${stats.unconfirmed === 1 ? ' is' : 's are'} unconfirmed. Reconcile them before treating any rate as final.`);
  if (stats.unresolved.length > 0) out.push(`${stats.unresolved.length} application${stats.unresolved.length === 1 ? ' is' : 's are'} still awaiting a response or reconciliation.`);
  if (!out.length) out.push('The response and interview rates use confirmed submissions in the chosen date range. Use them for review, not as a promise of future results.');
  return out;
}

/** Source, title and resume-version counts for the current pipeline plus follow-up reminders. */
export function pipelineOverview(items: PipelineItem[], now: number, options: ReminderOptions = {}) {
  return { counts: pipelineCounts(items), reminders: pipelineReminders(items, now, options) };
}
