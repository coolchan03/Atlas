/**
 * Projects the assistant's confirmed submission record onto the saved job. The assistant store is the
 * owner of submission records; the job only keeps the display/flow projection.
 */
import { useJobs } from '../jobStore';
import { hasConfirmedSubmission } from './submission';
import { jobWithSubmissionEvidence } from './applicationSnapshots';
import type { SubmissionRecord } from './submissionTypes';

/** Copies a confirmed submission record onto its saved job. Non-confirmed records and missing jobs are ignored. */
export function projectSubmissionToJob(record: SubmissionRecord): void {
  if (!hasConfirmedSubmission(record) || !record.confirmationRef) return;
  const store = useJobs.getState();
  const job = store.jobs.find((item) => item.id === record.jobId);
  if (!job) return;
  const updated = jobWithSubmissionEvidence(job, {
    confirmation: record.confirmationRef,
    note: 'Exact submission approved in the job assistant',
    now: record.submittedAt ?? Date.now(),
  });
  store.update(job.id, {
    application: updated.application, stage: updated.stage, appliedAt: updated.appliedAt, followUpAt: updated.followUpAt,
  });
}
