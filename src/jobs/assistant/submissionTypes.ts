/** Shared types for the application submission state machine (Atlantis job assistant, Part 2 section 5). */
import type { SubmissionPolicy } from './applicationEvidence';

export interface AutomaticLimits {
  employers?: string[];
  roles?: string[];
  minSalary?: number;
  maxSalary?: number;
  locations?: string[];
  maxPerDay?: number;
  maxTotal?: number;
  allowUploads?: boolean;
}
export interface StandingAuthorization {
  explicit: boolean;
  grantedAt: number;
  revokedAt?: number;
  siteRulesAccepted: boolean;
  limits: AutomaticLimits;
}
export interface SubmittedAnswer { id: string; question?: string; version: string; text: string; limit?: number }
export interface RequiredField { id: string; label: string; value?: string }
export interface SubmissionApproval {
  approvedAt: number;
  scope: 'exact_submission';
  employer: string;
  requisitionId: string;
  exportHash: string;
  resumeId: string;
  resumeVersion: string;
  coverLetterVersion: string;
  answerVersions: Record<string, string>;
  approvedBy?: string;
}
export interface SubmissionVersions {
  resumeId: string;
  resumeVersion: string;
  coverLetterVersion: string;
  answerVersions: Record<string, string>;
  exportHash: string;
  approvedDraftHash: string;
  resumeFilename: string;
  coverLetterFilename: string;
}
export interface SubmissionRequest {
  jobId: string;
  employer: string;
  requisitionId: string;
  title: string;
  location?: string;
  salary?: number;
  applicationUrl?: string;
  policy: SubmissionPolicy;
  exportedDraft: string;
  approvedDraft: string;
  resume: { id: string; version: string; filename: string; text: string };
  coverLetter?: { version: string; filename: string; text: string };
  answers: SubmittedAnswer[];
  requiredFields: RequiredField[];
  /** Names of attestations or signatures that need the person. */
  signaturesRequired?: string[];
  /** Voluntary or sensitive disclosures the person must choose themselves. */
  unapprovedDisclosures?: string[];
  approval?: SubmissionApproval;
  authorization?: StandingAuthorization;
  siteRules?: { allowAutomaticSubmission: boolean; allowUploads: boolean };
  /** True when the site uploads files or saves answers as soon as the form is touched. */
  uploadsImmediate?: boolean;
}
export type SubmissionStatus = 'draft' | 'awaiting_approval' | 'authorized' | 'submitting' | 'submitted' | 'unconfirmed' | 'paused' | 'closed';
export interface SubmissionBlocker { code: string; message: string; fieldIds?: string[] }
export interface SubmissionRecord {
  id: string;
  jobId: string;
  employer: string;
  requisitionId: string;
  policy: SubmissionPolicy;
  status: SubmissionStatus;
  attempt: number;
  versions?: SubmissionVersions;
  /** Saved request used to resume a paused form and to reconcile a crash or timeout. */
  snapshot?: SubmissionRequest;
  approvedAt?: number;
  submittedAt?: number;
  confirmationRef?: string;
  unconfirmedAt?: number;
  pausedAt?: number;
  blockers: SubmissionBlocker[];
  log: string[];
  updatedAt: number;
}
export interface SubmissionTransfer {
  jobId: string;
  employer: string;
  requisitionId: string;
  title: string;
  applicationUrl?: string;
  versions: SubmissionVersions;
  resume: { id: string; version: string; filename: string; text: string };
  coverLetter?: { version: string; filename: string; text: string };
  answers: SubmittedAnswer[];
  exportText: string;
  attempt: number;
}
export interface SubmissionAdapterResult { outcome: 'confirmed' | 'rejected' | 'timeout' | 'unknown'; confirmationRef?: string; detail?: string }
export interface SubmissionReconcileResult { found: boolean; confirmationRef?: string; detail?: string }
/** The site adapter is injected. The job assistant never performs a real submission in tests. */
export interface SubmissionAdapter {
  submit(transfer: SubmissionTransfer): Promise<SubmissionAdapterResult>;
  reconcile(transfer: SubmissionTransfer): Promise<SubmissionReconcileResult>;
}
