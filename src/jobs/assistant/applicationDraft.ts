/**
 * Saved application-preparation draft for one job. The assistant store owns this state; saved jobs only
 * keep their display/flow projection.
 */
import type { SubmissionPolicy } from './applicationEvidence';
import type { SubmissionApproval } from './submissionTypes';
import type { InterviewPrepRecord } from './interview';

export interface BehavioralDraft {
  question: string;
  full: string;
  form: string;
  spoken: string;
  fieldLimit: number;
  experienceId?: string;
}

export interface ApplicationDraft {
  policy?: SubmissionPolicy;
  draft?: string;
  approvedDraft?: string;
  approvedAt?: number;
  approval?: SubmissionApproval;
  planProgress?: Record<string, string>;
  /** Values the person typed for fields the planner asked about, kept so a paused form resumes. */
  fieldAnswers?: Record<string, string>;
  behavioral?: BehavioralDraft;
  whyGoal?: string;
  signed?: boolean;
  disclosuresAnswered?: boolean;
  siteRulesAllowAutomatic?: boolean;
  authSiteRulesAccepted?: boolean;
  lastSubmissionId?: string;
  interviewPrep?: InterviewPrepRecord;
}
