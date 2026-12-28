/**
 * Exact application request construction, approval binding, default draft and plan summary.
 * One builder (`buildApplicationRequest`) maps the saved assistant draft plus explicit overrides to the
 * submission request used by the application card, the chat tool and readiness checks.
 */
import type { Job } from '../jobs';
import type { ResumeFile } from '../../resume/resumeStore';
import { DEFAULT_SUBMISSION_POLICY, exportHash, resolveSubmissionPolicy, type SubmissionPolicy } from './applicationEvidence';
import { resumeForJob, type ApplicationPlan } from './applicationPlan';
import { versionsOf } from './submissionChecks';
import type { StandingAuthorization, SubmissionApproval, SubmissionRequest } from './submissionTypes';
import type { ApplicationDraft } from './applicationDraft';

const clean = (value: string | undefined): string => String(value ?? '').replace(/\s+/g, ' ').trim();

/** Stable version string for a resume attachment, recorded with any approval and submission. */
export function resumeVersionOf(resume: Pick<ResumeFile, 'id' | 'name' | 'addedAt'> | undefined): string {
  return resume ? `${resume.name || resume.id}@${resume.addedAt ?? 0}` : 'none';
}

/** A safe attachment filename: no folder parts and a real extension. */
export function safeAttachmentName(name: string | undefined, fallback = 'attachment.txt'): string {
  const base = clean(name).replace(/[\\/]/g, '-').replace(/^\.+/, '');
  if (!base) return fallback;
  return /\.[a-z0-9]{2,5}$/i.test(base) ? base : `${base}.txt`;
}

export interface SubmissionRequestInput {
  job: Job;
  policy: string | null | undefined;
  draft: string;
  approvedDraft?: string;
  approval?: SubmissionApproval;
  plan: ApplicationPlan;
  behavioral?: string;
  signed?: boolean;
  disclosuresAnswered?: boolean;
  siteRulesAllowAutomatic?: boolean;
  authorization?: StandingAuthorization;
  resumes: ResumeFile[];
  defaultResumeId?: string | null;
  now: number;
}

/** Builds the exact submission request from the saved job, approved draft and planned fields. */
export function buildSubmissionRequest(input: SubmissionRequestInput): SubmissionRequest {
  const policy: SubmissionPolicy = resolveSubmissionPolicy(input.policy ?? DEFAULT_SUBMISSION_POLICY);
  const chosen = resumeForJob({
    jobResumeId: input.job.resumeId,
    defaultResumeId: input.defaultResumeId ?? undefined,
    resumes: input.resumes.map((resume) => ({ id: resume.id, text: resume.text })),
  });
  const resumeFile = chosen.resume ? input.resumes.find((resume) => resume.id === chosen.resume!.id) : undefined;
  const resume = resumeFile
    ? { id: resumeFile.id, version: resumeVersionOf(resumeFile), filename: safeAttachmentName(resumeFile.name, 'resume.txt'), text: resumeFile.text }
    : { id: '', version: 'none', filename: '', text: '' };
  const coverLetter = input.job.coverLetter?.trim()
    ? { version: exportHash(input.job.coverLetter), filename: 'cover-letter.txt', text: input.job.coverLetter.slice(0, 20000) }
    : undefined;
  const fields = input.plan.fields;
  const completed = input.plan.completed;
  const answers = fields
    .filter((field) => field.kind === 'behavioral')
    .map((field) => ({
      id: field.id,
      question: field.label,
      version: exportHash(completed[field.id] ?? input.behavioral ?? ''),
      text: completed[field.id] ?? input.behavioral ?? '',
      ...(field.maxLength === undefined ? {} : { limit: field.maxLength }),
    }))
    .filter((answer) => answer.text.trim().length > 0);
  const requiredFields = fields
    .filter((field) => field.required && !['signature', 'identity', 'sensitive'].includes(field.kind))
    .map((field) => ({ id: field.id, label: field.label, value: completed[field.id] ?? input.plan.progress[field.id] ?? '' }));
  const signaturesRequired = input.signed ? [] : fields.filter((field) => field.kind === 'signature' || field.kind === 'identity').map((field) => field.label);
  const unapprovedDisclosures = input.disclosuresAnswered ? [] : fields.filter((field) => field.kind === 'sensitive').map((field) => field.label);
  return {
    jobId: input.job.id,
    employer: input.job.company,
    requisitionId: clean(input.job.requisitionId),
    title: input.job.title,
    ...(input.job.location ? { location: input.job.location } : {}),
    ...(input.job.pay?.min !== undefined ? { salary: input.job.pay.min } : {}),
    ...(input.job.applicationUrl || input.job.link ? { applicationUrl: input.job.applicationUrl ?? input.job.link } : {}),
    policy,
    exportedDraft: input.draft,
    approvedDraft: input.approvedDraft ?? '',
    resume,
    ...(coverLetter ? { coverLetter } : {}),
    answers,
    requiredFields,
    signaturesRequired,
    unapprovedDisclosures,
    ...(input.approval ? { approval: input.approval } : {}),
    ...(input.authorization ? { authorization: input.authorization } : {}),
    siteRules: { allowAutomaticSubmission: input.siteRulesAllowAutomatic === true, allowUploads: input.siteRulesAllowAutomatic === true },
    uploadsImmediate: false,
  };
}

export interface ApplicationRequestInput {
  job: Job;
  app: ApplicationDraft;
  plan: ApplicationPlan;
  authorization?: StandingAuthorization;
  resumes: ResumeFile[];
  defaultResumeId?: string | null;
  now: number;
  /** Policy override (for a specific attempt); defaults to the saved draft policy. */
  policy?: string | null;
  /** Draft override (for a specific attempt); defaults to the saved draft. */
  draft?: string;
  approvedDraft?: string;
  approval?: SubmissionApproval;
}

/** The one request builder for the application card and the chat tool: saved draft plus explicit overrides. */
export function buildApplicationRequest(input: ApplicationRequestInput): SubmissionRequest {
  return buildSubmissionRequest({
    job: input.job,
    policy: input.policy ?? input.app.policy ?? null,
    draft: input.draft ?? input.app.draft ?? '',
    approvedDraft: input.approvedDraft ?? input.app.approvedDraft,
    approval: input.approval ?? input.app.approval,
    plan: input.plan,
    behavioral: input.app.behavioral?.form,
    signed: input.app.signed,
    disclosuresAnswered: input.app.disclosuresAnswered,
    siteRulesAllowAutomatic: input.app.siteRulesAllowAutomatic,
    authorization: input.authorization,
    resumes: input.resumes,
    defaultResumeId: input.defaultResumeId,
    now: input.now,
  });
}

/** The exact-submission approval for a request. Any later change to files, answers or text makes it stale. */
export function approvalForRequest(request: SubmissionRequest, now: number): SubmissionApproval {
  const versions = versionsOf(request);
  return {
    approvedAt: now,
    scope: 'exact_submission',
    employer: request.employer,
    requisitionId: request.requisitionId,
    exportHash: versions.exportHash,
    resumeId: versions.resumeId,
    resumeVersion: versions.resumeVersion,
    coverLetterVersion: versions.coverLetterVersion,
    answerVersions: versions.answerVersions,
  };
}

/** A plain editable application draft built from the planned field values and the cover letter. */
export function buildDefaultApplicationDraft(plan: ApplicationPlan, job: Job): string {
  const lines = plan.fields
    .filter((field) => field.status === 'fill' && field.value)
    .map((field) => `${field.label}: ${field.value}`);
  const letter = job.coverLetter?.trim();
  return [lines.join('\n'), letter ? `Cover letter:\n${letter}` : ''].filter(Boolean).join('\n\n');
}

/** A compact plain-text summary of a plan: what is filled, what needs the person and what pauses. */
export function planSummary(plan: ApplicationPlan): string {
  const filled = plan.fields.filter((field) => field.status === 'fill').length;
  const ask = plan.fields.filter((field) => field.status === 'ask').length;
  const blank = plan.fields.filter((field) => field.status === 'leave_blank').length;
  const pause = plan.fields.filter((field) => field.status === 'pause').length;
  return `Filled ${filled}, needs your answer ${ask}, left blank ${blank}, pauses ${pause}.`;
}
