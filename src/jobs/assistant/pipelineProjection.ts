/**
 * Pipeline projection: combines saved jobs, assistant application drafts and confirmed submission records.
 * Assistant submission records are authoritative; job.application is read only as a compatibility fallback
 * for older data or chat-recorded confirmations that have no assistant attempt record.
 */
import type { Job } from '../jobs';
import { confirmationProblem } from '../jobFlow';
import { hasConfirmedSubmission } from './submission';
import type { SubmissionRecord } from './submissionTypes';
import type { InterviewPrepRecord } from './interview';
import {
  PIPELINE_DAY, patternsAsSuggestions, pipelineOverview, responseAndInterviewStats,
  type PipelineItem, type PipelineState, type PipelineStats,
} from './pipeline';

const CHANNEL_LABEL: Record<string, string> = {
  'employer-portal': 'employer portal', 'authorized-portal': 'authorized portal', 'third-party-board': 'job board', unknown: 'unknown source',
};

function jobSubmissionEvidence(job: Job): { submittedAt?: number; confirmationRef?: string } {
  const flow = job.application;
  if (!flow || flow.submittedAt === undefined) return {};
  const confirmationRef = flow.confirmation;
  if (confirmationProblem(confirmationRef) !== null) return {};
  return { submittedAt: flow.submittedAt, confirmationRef };
}

function latestAttempt(submissions: SubmissionRecord[]): SubmissionRecord | undefined {
  return submissions
    .map((record, index) => ({ record, index }))
    .sort((a, b) => (b.record.updatedAt ?? 0) - (a.record.updatedAt ?? 0) || b.index - a.index)[0]?.record;
}

function latestConfirmed(submissions: SubmissionRecord[]): SubmissionRecord | undefined {
  return submissions
    .map((record, index) => ({ record, index }))
    .filter(({ record }) => hasConfirmedSubmission(record))
    .sort((a, b) => (b.record.submittedAt ?? 0) - (a.record.submittedAt ?? 0) || b.index - a.index)[0]?.record;
}

function derivedState(job: Job, input: {
  latestSubmission?: SubmissionRecord;
  application?: { draft?: string; approvedDraft?: string; interviewPrep?: InterviewPrepRecord };
  hasSubmission: boolean;
}): PipelineState {
  if (job.stage === 'offer') return 'offer';
  if (job.stage === 'rejected') return 'rejection';
  if (job.stage === 'withdrawn') return 'withdrawn';
  if (input.application?.interviewPrep || job.stage === 'interview') {
    return input.hasSubmission ? 'interview' : 'awaiting_user';
  }
  if (!input.hasSubmission && (input.latestSubmission?.status === 'unconfirmed' || input.latestSubmission?.status === 'submitting')) {
    return 'unconfirmed';
  }
  if (input.hasSubmission || job.stage === 'applied') return 'submitted';
  if (input.latestSubmission?.status === 'paused') return 'awaiting_user';
  if (input.application?.approvedDraft || input.application?.draft || job.coverLetter?.trim()) return 'prepared';
  if (job.application && job.application.phase !== 'collected') return 'prepared';
  return 'found';
}

export interface PipelineDeriveInput {
  jobs: Job[];
  submissions: SubmissionRecord[];
  applications: Record<string, { draft?: string; approvedDraft?: string; interviewPrep?: InterviewPrepRecord }>;
}

/** One pipeline item per saved job, in the 11 pipeline states, with the evidence behind its state. */
export function derivePipelineItems(input: PipelineDeriveInput): PipelineItem[] {
  return input.jobs.map((job) => {
    const submissions = input.submissions.filter((record) => record.jobId === job.id);
    const application = input.applications[job.id];
    const evidence = jobSubmissionEvidence(job);
    const confirmedRecord = latestConfirmed(submissions);
    const hasSubmission = !!confirmedRecord || evidence.submittedAt !== undefined;
    const latestSubmission = latestAttempt(submissions);
    const state = derivedState(job, { latestSubmission, application, hasSubmission });
    const submittedAt = confirmedRecord?.submittedAt ?? evidence.submittedAt;
    const confirmationRef = confirmedRecord?.confirmationRef ?? evidence.confirmationRef;
    const interviewAt = job.interviewAt ?? (state === 'interview' ? application?.interviewPrep?.invitationAt : undefined);
    const source = job.sources?.[0]?.sourceLabel ?? job.sources?.[0]?.sourceId ?? CHANNEL_LABEL[job.channel ?? 'unknown'] ?? 'unknown source';
    const respondedAt = ['interview', 'offer', 'rejection'].includes(state) ? (interviewAt ?? job.updatedAt) : undefined;
    return {
      id: `pipeline-${job.id}`,
      jobId: job.id,
      employer: job.company,
      title: job.title,
      ...(job.requisitionId ? { requisitionId: job.requisitionId } : {}),
      source,
      resumeVersion: confirmedRecord?.versions?.resumeVersion ?? job.resumeId ?? 'not set',
      state,
      foundAt: job.createdAt,
      updatedAt: job.updatedAt,
      ...(submittedAt !== undefined ? { submittedAt } : {}),
      ...(submittedAt !== undefined ? { confirmedAt: submittedAt } : {}),
      ...(respondedAt !== undefined ? { respondedAt } : {}),
      ...(interviewAt !== undefined ? { interviewAt } : {}),
      ...(confirmationRef ? { confirmationRef } : {}),
    };
  });
}

export interface PipelineSummary {
  items: PipelineItem[];
  counts: ReturnType<typeof pipelineOverview>['counts'];
  reminders: ReturnType<typeof pipelineOverview>['reminders'];
  stats: PipelineStats;
  suggestions: string[];
  range: { from: number; to: number };
}

/** Pipeline counts, reminders and honest response/interview rates for the last 90 days. */
export function summarizePipeline(input: PipelineDeriveInput, now: number): PipelineSummary {
  const items = derivePipelineItems(input);
  const overview = pipelineOverview(items, now);
  const range = { from: now - 90 * PIPELINE_DAY, to: now };
  const stats = responseAndInterviewStats(items, range);
  return { items, ...overview, stats, suggestions: patternsAsSuggestions(stats), range };
}

/** Plain-text pipeline summary for the chat tool. */
export function pipelineSummaryText(summary: PipelineSummary): string {
  const stats = summary.stats;
  const lines = [
    `Applications: ${summary.counts.total}. States: ${summary.items.map((item) => `${item.title} at ${item.employer}: ${item.state}`).join('; ') || 'none saved'}.`,
    `Reminders: ${summary.reminders.length ? summary.reminders.map((item) => item.text).join(' ') : 'none due'}.`,
    `Last 90 days: ${stats.sampleSize} confirmed submission${stats.sampleSize === 1 ? '' : 's'}, ${stats.responses} response${stats.responses === 1 ? '' : 's'} (${stats.responseRate === null ? 'rate unavailable' : `${Math.round(stats.responseRate * 100)}%`}), ${stats.interviews} interview${stats.interviews === 1 ? '' : 's'} (${stats.interviewRate === null ? 'rate unavailable' : `${Math.round(stats.interviewRate * 100)}%`}), ${stats.unconfirmed} unconfirmed.`,
    `Unresolved: ${stats.unresolved.length ? stats.unresolved.map((item) => `${item.title} at ${item.employer} (${item.reason})`).join('; ') : 'none'}.`,
    ...summary.suggestions,
  ];
  return lines.join('\n');
}
