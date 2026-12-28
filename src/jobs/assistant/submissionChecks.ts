/**
 * Submission readiness checks (Atlantis job assistant, Part 2 section 5).
 * Verifies the exact employer, requisition, files, answers, approval scope, duplicates and automatic limits.
 * Nothing here sends anything; it only returns the blockers and the next safe action.
 */
import { compareExportToApproved, exportHash, type SubmissionPolicy } from './applicationEvidence';
import type {
  AutomaticLimits, StandingAuthorization, SubmissionApproval, SubmissionBlocker, SubmissionRecord, SubmissionRequest,
  SubmissionTransfer, SubmissionVersions,
} from './submissionTypes';

export type SubmissionAction = 'find_only' | 'prepare' | 'submit' | 'pause' | 'blocked';
export interface SubmissionCheckInput { request: SubmissionRequest; history: SubmissionRecord[]; now: number }
export interface SubmissionCheck { action: SubmissionAction; ready: boolean; blockers: SubmissionBlocker[]; duplicateOf?: string; versions: SubmissionVersions; transfer?: SubmissionTransfer }

const PLACEHOLDER_CONFIRMATION = /^(x+|n\/?a|none|null|unknown|tbd|todo|pending|-+|test|dummy|placeholder|yes|submitted)$/i;

/** A real confirmation identifier from the site; placeholders are refused. */
export function isRealConfirmationRef(value: string | undefined): boolean {
  const clean = String(value ?? '').replace(/\s+/g, ' ').trim();
  return clean.length >= 3 && !PLACEHOLDER_CONFIRMATION.test(clean) && /[a-z0-9]/i.test(clean);
}

/** Persistent duplicate key: same employer and requisition always map to one string. */
export const submissionKey = (employer: string, requisitionId: string): string =>
  `${String(employer ?? '').trim().toLowerCase().replace(/\s+/g, ' ')}::${String(requisitionId ?? '').trim().toLowerCase()}`;

const blocker = (code: string, message: string, fieldIds?: string[]): SubmissionBlocker => ({ code, message, ...(fieldIds?.length ? { fieldIds } : {}) });

/** The exact versions that are approved and later recorded. */
export function versionsOf(request: SubmissionRequest): SubmissionVersions {
  const answerVersions: Record<string, string> = {};
  for (const answer of request.answers) answerVersions[answer.id] = answer.version;
  return {
    resumeId: request.resume.id,
    resumeVersion: request.resume.version,
    coverLetterVersion: request.coverLetter?.version ?? '',
    answerVersions,
    exportHash: exportHash(request.exportedDraft),
    approvedDraftHash: exportHash(request.approvedDraft),
    resumeFilename: request.resume.filename,
    coverLetterFilename: request.coverLetter?.filename ?? '',
  };
}

/** The payload handed to an injected site adapter. */
export function transferOf(request: SubmissionRequest, versions: SubmissionVersions, attempt = 1): SubmissionTransfer {
  return {
    jobId: request.jobId, employer: request.employer, requisitionId: request.requisitionId, title: request.title,
    applicationUrl: request.applicationUrl, versions,
    resume: request.resume, coverLetter: request.coverLetter, answers: request.answers,
    exportText: request.exportedDraft, attempt,
  };
}

function duplicateBlocker(request: SubmissionRequest, history: SubmissionRecord[]): { item?: SubmissionBlockMatch } {
  const key = submissionKey(request.employer, request.requisitionId);
  const previous = history.find((record) => submissionKey(record.employer, record.requisitionId) === key
    && (record.status === 'submitting' || record.status === 'submitted' || record.status === 'unconfirmed'
      || record.submittedAt !== undefined || record.unconfirmedAt !== undefined || record.confirmationRef !== undefined));
  return previous ? { item: { record: previous, code: 'duplicate_submission', message: `A submission already exists for ${request.employer} (requisition ${request.requisitionId || 'unknown'}), status ${previous.status}. Do not submit twice. Reconcile or reopen it for review first.` } } : {};
}
interface SubmissionBlockMatch { record: SubmissionRecord; code: string; message: string }

function fileBlockers(request: SubmissionRequest): SubmissionBlocker[] {
  const out: SubmissionBlocker[] = [];
  const safeName = (name: string): boolean => !!name.trim() && !/[\\/]/.test(name) && /\.[a-z0-9]{2,5}$/i.test(name);
  if (!safeName(request.resume.filename) || !request.resume.text.trim()) out.push(blocker('invalid_attachment', 'The resume file is missing, empty or has an unsafe filename.', ['resume']));
  if (request.coverLetter && (!safeName(request.coverLetter.filename) || !request.coverLetter.text.trim())) out.push(blocker('invalid_attachment', 'The cover letter file is missing, empty or has an unsafe filename.', ['cover_letter']));
  return out;
}

function fieldAndAnswerBlockers(request: SubmissionRequest): SubmissionBlocker[] {
  const out: SubmissionBlocker[] = [];
  if (!request.requisitionId.trim()) out.push(blocker('missing_requisition', 'Verify the employer requisition ID before submitting.'));
  const missing = request.requiredFields.filter((field) => !(field.value ?? '').trim());
  if (missing.length) out.push(blocker('missing_required', `Pause for the person: required fields are empty (${missing.map((f) => f.label).join(', ')}).`, missing.map((f) => f.id)));
  const empty = request.answers.filter((a) => !a.text.trim());
  if (empty.length) out.push(blocker('answer_empty', `Required answers are empty (${empty.map((a) => a.id).join(', ')}).`, empty.map((a) => a.id)));
  const long = request.answers.filter((a) => a.limit !== undefined && a.text.length > a.limit);
  if (long.length) out.push(blocker('answer_too_long', `Answers exceed the field limit (${long.map((a) => `${a.id}: ${a.text.length}/${a.limit}`).join(', ')}).`, long.map((a) => a.id)));
  return out;
}

function approvalBlockers(request: SubmissionRequest, versions: SubmissionVersions, exportMismatch: boolean): SubmissionBlocker[] {
  const approval: SubmissionApproval | undefined = request.approval;
  if (!approval) {
    const code = request.uploadsImmediate ? 'upload_authorization_required' : 'approval_required';
    const message = request.uploadsImmediate
      ? 'This site uploads files or saves answers immediately. Get approval for this exact transfer before anything is sent.'
      : 'Get approval for the exact submission (employer, requisition, files and answers) before sending.';
    return [blocker(code, message)];
  }
  if (approval.scope !== 'exact_submission') return [blocker('approval_stale', 'Approval scope is not an exact submission. Review it again.')];
  if (exportMismatch) return [];
  const answerKeys = Object.keys(versions.answerVersions).sort();
  const approvalKeys = Object.keys(approval.answerVersions ?? {}).sort();
  const answersMatch = answerKeys.length === approvalKeys.length && answerKeys.every((key) => approval.answerVersions[key] === versions.answerVersions[key]);
  const matches = approval.exportHash === versions.exportHash
    && approval.employer.trim().toLowerCase() === request.employer.trim().toLowerCase()
    && approval.requisitionId.trim().toLowerCase() === request.requisitionId.trim().toLowerCase()
    && approval.resumeId === versions.resumeId && approval.resumeVersion === versions.resumeVersion
    && approval.coverLetterVersion === versions.coverLetterVersion && answersMatch;
  return matches ? [] : [blocker('approval_stale', 'Something changed after approval (employer, requisition, files, answers or export). Review the exact submission again.')];
}

function authorizationBlockers(request: SubmissionRequest, auth: StandingAuthorization | undefined, now: number): SubmissionBlocker[] {
  if (!auth) return [blocker('authorization_required', 'Automatic submission needs explicit standing authorization. Nothing was sent.')];
  const out: SubmissionBlocker[] = [];
  if (!auth.explicit) out.push(blocker('authorization_not_explicit', 'Standing authorization was not explicit. Nothing was sent.'));
  if (!Number.isFinite(auth.grantedAt) || auth.grantedAt > now) out.push(blocker('authorization_invalid', 'Standing authorization is not valid yet.'));
  if (auth.revokedAt !== undefined && auth.revokedAt <= now) out.push(blocker('authorization_revoked', 'Automatic submission was revoked. Nothing was sent.'));
  if (!auth.siteRulesAccepted) out.push(blocker('site_rules_not_accepted', 'The site rules for automatic submission were not accepted.'));
  if (request.siteRules?.allowAutomaticSubmission !== true) out.push(blocker('site_rules_forbid_automatic', 'This site does not allow automatic submission. Complete it with review.'));
  return out;
}

function allowanceBlockers(request: SubmissionRequest, limits: AutomaticLimits): SubmissionBlocker[] {
  const out: SubmissionBlocker[] = [];
  if (limits.employers?.length && !limits.employers.some((name) => name.trim().toLowerCase() === request.employer.trim().toLowerCase())) {
    out.push(blocker('outside_authorization', `The employer ${request.employer} is outside the standing authorization.`));
  }
  if (limits.roles?.length && !limits.roles.some((name) => request.title.toLowerCase().includes(name.trim().toLowerCase()))) {
    out.push(blocker('outside_authorization', `The role ${request.title} is outside the standing authorization.`));
  }
  if (limits.locations?.length) {
    if (!request.location?.trim()) out.push(blocker('unknown_required_info', 'The authorization limits locations, but this posting has no known location. Paused for review.'));
    else if (!limits.locations.some((place) => request.location!.toLowerCase().includes(place.trim().toLowerCase()))) out.push(blocker('outside_authorization', `The location ${request.location} is outside the standing authorization.`));
  }
  if (limits.minSalary !== undefined || limits.maxSalary !== undefined) {
    if (request.salary === undefined) out.push(blocker('unknown_required_info', 'The authorization has pay limits, but this posting states no pay. Paused for review.'));
    else if ((limits.minSalary !== undefined && request.salary < limits.minSalary) || (limits.maxSalary !== undefined && request.salary > limits.maxSalary)) out.push(blocker('outside_authorization', `The pay ${request.salary} is outside the standing authorization.`));
  }
  if (limits.allowUploads === false && request.uploadsImmediate) out.push(blocker('uploads_not_allowed', 'Automatic submission is not authorized to upload files to this site.'));
  return out;
}

function volumeBlockers(input: { history: SubmissionRecord[]; now: number; limits: AutomaticLimits }): SubmissionBlocker[] {
  const out: SubmissionBlocker[] = [];
  const attempts = input.history.filter((record) => record.status === 'submitted' || record.status === 'submitting' || record.status === 'unconfirmed');
  if (input.limits.maxPerDay !== undefined) {
    const today = new Date(input.now).toISOString().slice(0, 10);
    const countToday = attempts.filter((record) => new Date(record.submittedAt ?? record.updatedAt).toISOString().slice(0, 10) === today).length;
    if (countToday >= input.limits.maxPerDay) out.push(blocker('volume_limit', `The daily limit of ${input.limits.maxPerDay} automatic submissions is reached.`));
  }
  if (input.limits.maxTotal !== undefined && attempts.length >= input.limits.maxTotal) out.push(blocker('volume_limit', `The standing authorization allows ${input.limits.maxTotal} submissions in total.`));
  return out;
}

function automaticBlockers(input: { request: SubmissionRequest; history: SubmissionRecord[]; now: number; auth?: StandingAuthorization }): SubmissionBlocker[] {
  const auth = input.auth;
  const out = authorizationBlockers(input.request, auth, input.now);
  if (!auth) return out;
  const limits = auth.limits ?? {};
  out.push(...allowanceBlockers(input.request, limits), ...volumeBlockers({ history: input.history, now: input.now, limits }));
  return out;
}

const PAUSE_CODES = new Set(['approval_required', 'approval_stale', 'export_mismatch', 'upload_authorization_required', 'signature_required', 'unapproved_disclosure', 'missing_required', 'unknown_required_info']);

/** Decides the next safe action: submit, pause for the person, or block. Never submits anything itself. */
export function checkSubmissionReadiness(input: SubmissionCheckInput): SubmissionCheck {
  const { request, history, now } = input;
  const versions = versionsOf(request);
  if (request.policy === 'find_only') {
    return { action: 'find_only', ready: false, blockers: [blocker('find_only', 'Policy is Find only: collect and rank openings, nothing is sent.')], versions };
  }
  if (request.policy === 'prepare') {
    return { action: 'prepare', ready: false, blockers: [blocker('prepare_only', 'Policy is Prepare: drafts only. Nothing is sent.')], versions };
  }
  const blockers: SubmissionBlocker[] = [];
  const duplicate = duplicateBlocker(request, history);
  if (duplicate.item) blockers.push(blocker(duplicate.item.code, duplicate.item.message));
  const comparison = compareExportToApproved(request.approvedDraft, request.exportedDraft);
  const exportMismatch = !comparison.match;
  if (exportMismatch) {
    const first = comparison.differences[0];
    const detail = first ? ` (line ${first.line ?? '?'}: ${first.kind})` : '';
    blockers.push(blocker('export_mismatch', `The final export does not match the approved draft${detail}. Review and approve it again.`));
  }
  blockers.push(...fieldAndAnswerBlockers(request), ...fileBlockers(request), ...approvalBlockers(request, versions, exportMismatch));
  if ((request.signaturesRequired ?? []).some((item) => item.trim())) {
    const names = (request.signaturesRequired ?? []).filter((item) => item.trim());
    blockers.push(blocker('signature_required', `Pause for the person: attestation or signature required (${names.join(', ')}). Completed fields are saved; resume after they sign.`, names));
  }
  if ((request.unapprovedDisclosures ?? []).some((item) => item.trim())) {
    const names = (request.unapprovedDisclosures ?? []).filter((item) => item.trim());
    blockers.push(blocker('unapproved_disclosure', `Pause for the person: sensitive or voluntary disclosures need an explicit choice (${names.join(', ')}).`, names));
  }
  if (request.policy === 'authorized_automatic') blockers.push(...automaticBlockers({ request, history, now, auth: request.authorization }));
  if (blockers.length === 0) {
    return { action: 'submit', ready: true, blockers: [], versions, transfer: transferOf(request, versions, 1) };
  }
  const structural = blockers.some((item) => !PAUSE_CODES.has(item.code));
  return {
    action: structural ? 'blocked' : 'pause', ready: false, blockers, versions,
    ...(duplicate.item ? { duplicateOf: duplicate.item.record.id } : {}),
  };
}

/** Safe label for a policy when shown to the person. */
export const policyLabel = (policy: SubmissionPolicy): string => (policy === 'find_only' ? 'Find only' : policy === 'prepare' ? 'Prepare' : policy === 'assisted_application' ? 'Assisted application' : 'Authorized automatic application');
