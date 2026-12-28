/**
 * Bridge between assistant submission records and a saved job's flow: exact interview snapshots,
 * current resume snapshots and projecting a confirmed submission onto the job for display and follow-ups.
 * The assistant submission record is the source of truth; job.application is a projection kept for Jobs
 * and a compatibility fallback for older data or chat-recorded confirmations without an assistant record.
 */
import type { Job, JobApplicationFlow } from '../jobs';
import type { ResumeFile } from '../../resume/resumeStore';
import { exportHash } from './applicationEvidence';
import { hasConfirmedSubmission } from './submission';
import { confirmationProblem, flowOf, advanceJobFlow, type JobFlowStep } from '../jobFlow';
import { setStage } from '../jobs';
import { resumeVersionOf } from './applicationRequest';
import { resumeForJob } from './applicationPlan';
import type { SubmissionRecord } from './submissionTypes';
import type { InterviewPrepRecord, SubmittedApplicationSnapshot } from './interview';

/** Opens the interview snapshot from a confirmed submission record. Returns null without a real confirmation. */
export function submissionSnapshotFromRecord(record: SubmissionRecord | undefined, job: Job): SubmittedApplicationSnapshot | null {
  if (!record || !hasConfirmedSubmission(record) || !record.snapshot || !record.submittedAt || !record.confirmationRef) return null;
  const snapshot = record.snapshot;
  return {
    jobId: job.id,
    employer: record.employer,
    requisitionId: record.requisitionId,
    title: job.title,
    submittedAt: record.submittedAt,
    confirmationRef: record.confirmationRef,
    resume: { id: snapshot.resume.id, version: snapshot.resume.version, text: snapshot.resume.text },
    ...(snapshot.coverLetter ? { coverLetter: { version: snapshot.coverLetter.version, text: snapshot.coverLetter.text } } : {}),
    answers: snapshot.answers.map((answer) => ({
      id: answer.id, ...(answer.question ? { question: answer.question } : {}), version: answer.version, text: answer.text,
    })),
    posting: job.posting,
    ...(job.companyBrief ? { employerBrief: job.companyBrief } : {}),
  };
}

/** The current resume (for the notice when it differs from the submitted version). */
export function currentResumeSnapshot(resumes: ResumeFile[], jobResumeId: string | undefined, defaultResumeId: string | null | undefined) {
  const chosen = resumeForJob({ jobResumeId, defaultResumeId: defaultResumeId ?? undefined, resumes: resumes.map((resume) => ({ id: resume.id, text: resume.text })) });
  if (!chosen.resume) return undefined;
  const file = resumes.find((resume) => resume.id === chosen.resume!.id);
  if (!file) return undefined;
  return { id: file.id, version: resumeVersionOf(file), text: file.text };
}

/** Keeps the newest research history entry while the submitted snapshot stays untouched. */
export function latestInterviewRecord(records: InterviewPrepRecord[]): InterviewPrepRecord | undefined {
  return records[records.length - 1];
}

/** The newest confirmed submission for one job by submitted time, with array order as the tie-breaker. */
function latestConfirmedForJob(submissions: SubmissionRecord[], jobId: string): SubmissionRecord | undefined {
  const confirmed = submissions
    .map((record, index) => ({ record, index }))
    .filter(({ record }) => record.jobId === jobId && hasConfirmedSubmission(record))
    .sort((a, b) => (b.record.submittedAt ?? 0) - (a.record.submittedAt ?? 0) || b.index - a.index);
  return confirmed[0]?.record;
}

/**
 * The exact submitted application for one job: from the latest confirmed SubmissionRecord, or from the existing
 * application flow when it carries a real confirmation reference. Null until a confirmed submission exists.
 */
export function interviewSnapshotForJob(input: {
  job: Job; submissions: SubmissionRecord[]; resumes: ResumeFile[]; defaultResumeId?: string | null;
}): SubmittedApplicationSnapshot | null {
  const { job, submissions, resumes, defaultResumeId } = input;
  const fromRecord = submissionSnapshotFromRecord(latestConfirmedForJob(submissions, job.id), job);
  if (fromRecord) return fromRecord;
  const flow = job.application;
  if (!flow || flow.submittedAt === undefined || confirmationProblem(flow.confirmation) !== null) return null;
  const resume = resumes.find((file) => file.id === job.resumeId) ?? resumes.find((file) => file.id === defaultResumeId) ?? resumes[0];
  return {
    jobId: job.id, employer: job.company, requisitionId: job.requisitionId ?? '', title: job.title,
    submittedAt: flow.submittedAt, confirmationRef: flow.confirmation as string,
    resume: { id: resume?.id ?? '', version: resumeVersionOf(resume), text: resume?.text ?? '' },
    ...(job.coverLetter ? { coverLetter: { version: exportHash(job.coverLetter), text: job.coverLetter } } : {}),
    answers: [], posting: job.posting,
    ...(job.companyBrief ? { employerBrief: job.companyBrief } : {}),
  };
}

/**
 * Projects a confirmed submission onto the job's application flow so the stage, follow-up day and
 * confirmation stay consistent with the rest of Jobs. Fills missing flow steps in order. It never
 * regresses a stage that is already past applied (interview, offer, rejected or withdrawn) and keeps
 * the job's flow confirmation aligned with the authoritative submission record.
 */
export function jobWithSubmissionEvidence(job: Job, input: { confirmation: string; note?: string; now: number }): Job {
  let current = job;
  const steps: JobFlowStep[] = ['resume_tailored', 'cover_letter_ready', 'reviewed', 'approved', 'submitted'];
  for (const step of steps) {
    const outcome = advanceJobFlow(current, step, step === 'submitted'
      ? { confirmation: input.confirmation, now: input.now }
      : step === 'reviewed'
        ? { note: input.note ?? 'Exact submission approved in the job assistant', now: input.now }
        : { now: input.now });
    if (outcome.ok) current = outcome.job;
  }
  const flow = current.application ?? flowOf(current);
  const synced: JobApplicationFlow = {
    ...flow,
    phase: 'submitted',
    submittedAt: flow.submittedAt ?? input.now,
    confirmation: input.confirmation,
  };
  current = { ...current, application: synced };
  if (job.stage === 'saved' || job.stage === 'applied') {
    return setStage(current, 'applied', input.now);
  }
  return { ...current, updatedAt: input.now, appliedAt: current.appliedAt ?? synced.submittedAt };
}
