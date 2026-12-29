/**
 * Application submission state machine (Atlantis job assistant, Part 2 section 5).
 * The adapter is injected and tests use fakes. The library never submits by itself, never retries a timeout,
 * and never records "submitted" without a real confirmation reference from the site.
 */
import { redactSensitive } from './experiences';
import { checkSubmissionReadiness, isRealConfirmationRef, submissionKey, transferOf, versionsOf, type SubmissionCheck } from './submissionChecks';
import type { SubmissionAdapter, SubmissionBlocker, SubmissionRecord, SubmissionRequest } from './submissionTypes';

export interface SubmissionBeginInput { request: SubmissionRequest; history: SubmissionRecord[]; now: number; id?: string }
export interface SubmissionBeginResult { record: SubmissionRecord; check: SubmissionCheck }
export type SubmissionRecoveryAction = 'restore_draft' | 'reconcile' | 'done' | 'none';
export interface SubmissionExecution { record: SubmissionRecord; action: 'submitted' | 'reconcile' | 'paused' | 'none' }

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** Removes secrets, tokens, e-mail addresses, phone-like numbers, SSNs and account numbers from logs. */
export function redactSubmissionLog(text: string, sensitiveTerms: string[] = []): string {
  let out = redactSensitive(String(text ?? ''), { extraTerms: sensitiveTerms }).text;
  out = out.replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]');
  out = out.replace(/\b(password|passcode|secret|token|api[_-]?key|cookie|session)\b\s*[:=]\s*[^\s,;]+/gi, '$1=[redacted]');
  return out;
}

const appendLog = (record: SubmissionRecord, text: string, at: number): SubmissionRecord => ({
  ...record,
  log: [...record.log, redactSubmissionLog(text)].slice(-60),
  updatedAt: at,
});

const statusBlockers = (check: SubmissionCheck): SubmissionBlocker[] => check.blockers.map((item) => ({ ...item }));

/** Creates the attempt record. The caller must persist it before calling executeSubmission. */
export function beginSubmission(input: SubmissionBeginInput): SubmissionBeginResult {
  const { request, history, now } = input;
  const check = checkSubmissionReadiness({ request, history, now });
  const id = input.id ?? `sub-${now}-${submissionKey(request.employer, request.requisitionId).replace(/[^a-z0-9]+/g, '-').slice(0, 60)}`;
  const base: SubmissionRecord = {
    id, jobId: request.jobId, employer: request.employer, requisitionId: request.requisitionId,
    policy: request.policy, status: 'draft', attempt: 0, versions: check.versions, snapshot: clone(request),
    blockers: [], log: [], updatedAt: now,
  };
  if (check.ready && check.action === 'submit') {
    const record: SubmissionRecord = {
      ...base, status: 'submitting', attempt: 1, approvedAt: request.approval?.approvedAt,
      log: [redactSubmissionLog(`Exact submission authorized for ${request.employer} (requisition ${request.requisitionId}) under ${request.policy}.`, [])],
    };
    return { record, check };
  }
  const paused = check.action === 'pause';
  const record: SubmissionRecord = {
    ...base,
    status: paused ? 'paused' : 'draft',
    ...(paused ? { pausedAt: now } : {}),
    blockers: statusBlockers(check),
    log: [redactSubmissionLog(`Not sent: ${check.blockers.map((item) => item.message).join(' ')}`, [])],
  };
  return { record, check };
}

/** Stops a persisted attempt before anything was pressed, so it is no longer an in-flight lock. */
export function abortSubmissionBeforeSend(record: SubmissionRecord, message: string, now = Date.now()): SubmissionRecord {
  if (record.status !== 'submitting') return record;
  const reason = String(message ?? '').trim() || 'The page did not pass the final review before submitting.';
  return {
    ...appendLog(record, `Not sent: ${reason}`, now),
    status: 'paused', pausedAt: now, blockers: [{ code: 'blocked_before_send', message: redactSubmissionLog(reason) }],
  };
}

/** Records an attempt whose press may have reached the site but whose outcome is unknown. Never retried automatically. */
export function markSubmissionOutcomeUnknown(record: SubmissionRecord, message: string, now = Date.now()): SubmissionRecord {
  if (record.status !== 'submitting') return record;
  const note = String(message ?? '').trim() || 'Submission unconfirmed. Inspect the portal before any retry.';
  return { ...appendLog(record, note, now), status: 'unconfirmed', unconfirmedAt: now };
}

/** Sends the authorized attempt once. Timeout, unknown outcome or an error becomes "Submission unconfirmed". */
export async function executeSubmission(input: { record: SubmissionRecord; request?: SubmissionRequest; adapter: SubmissionAdapter; now?: number }): Promise<SubmissionExecution> {
  const now = input.now ?? Date.now();
  let record = input.record;
  if (record.status !== 'submitting') return { record, action: 'none' };
  const request = input.request ?? record.snapshot;
  if (!request) {
    const next = { ...appendLog(record, 'Submission unconfirmed: the saved request is missing. Nothing was sent again.', now), status: 'unconfirmed' as const, unconfirmedAt: now };
    return { record: next, action: 'reconcile' };
  }
  const transfer = transferOf(request, record.versions ?? versionsOf(request), record.attempt || 1);
  try {
    const result = await input.adapter.submit(transfer);
    if (result.outcome === 'confirmed' && isRealConfirmationRef(result.confirmationRef)) {
      const ref = String(result.confirmationRef).trim();
      const next = { ...appendLog(record, `Submission confirmed with reference ${ref}.`, now), status: 'submitted' as const, submittedAt: record.submittedAt ?? now, confirmationRef: ref, blockers: [] };
      return { record: next, action: 'submitted' };
    }
    if (result.outcome === 'confirmed') {
      const next = { ...appendLog(record, 'Site replied confirmed without a valid confirmation reference. Submission unconfirmed; inspect the portal.', now), status: 'unconfirmed' as const, unconfirmedAt: now };
      return { record: next, action: 'reconcile' };
    }
    if (result.outcome === 'rejected') {
      const safeDetail = result.detail?.trim() ? redactSubmissionLog(result.detail.trim().slice(0, 200)) : '';
      const reason = safeDetail ? `: ${safeDetail}` : '';
      const next: SubmissionRecord = {
        ...appendLog(record, `Site rejected the attempt${reason}. Form paused; nothing was marked submitted.`, now),
        status: 'paused', pausedAt: now, blockers: [{ code: 'rejected', message: `The site rejected the attempt${reason}.` }],
      };
      return { record: next, action: 'paused' };
    }
    const kind = result.outcome === 'timeout' ? 'timeout' : 'unknown result';
    const next = { ...appendLog(record, `Submission unconfirmed (${kind}). Inspect the portal and reconcile before any retry.`, now), status: 'unconfirmed' as const, unconfirmedAt: now };
    return { record: next, action: 'reconcile' };
  } catch (error) {
    const detail = error instanceof Error ? error.message.slice(0, 160) : 'connection error';
    const next = { ...appendLog(record, `Submission unconfirmed: connection error interrupted the attempt (${detail}). Inspect the portal and reconcile before any retry.`, now), status: 'unconfirmed' as const, unconfirmedAt: now };
    return { record: next, action: 'reconcile' };
  }
}

/** Checks the portal for an unconfirmed attempt. It never sends a second submission. */
export async function reconcileSubmission(input: { record: SubmissionRecord; request?: SubmissionRequest; adapter: SubmissionAdapter; now?: number }): Promise<SubmissionExecution> {
  const now = input.now ?? Date.now();
  let record = input.record;
  if (record.status === 'submitted') return { record, action: 'none' };
  if (record.status === 'submitting') record = { ...record, status: 'unconfirmed', unconfirmedAt: record.unconfirmedAt ?? now };
  if (record.status !== 'unconfirmed') return { record, action: 'none' };
  const request = input.request ?? record.snapshot;
  if (!request) {
    return { record: appendLog(record, 'Reconcile impossible: no saved transfer. Inspect the portal; do not retry automatically.', now), action: 'reconcile' };
  }
  const transfer = transferOf(request, record.versions ?? versionsOf(request), record.attempt || 1);
  try {
    const result = await input.adapter.reconcile(transfer);
    if (result.found && isRealConfirmationRef(result.confirmationRef)) {
      const ref = String(result.confirmationRef).trim();
      const next = { ...appendLog(record, `Reconciled with the site: submission confirmed with reference ${ref}.`, now), status: 'submitted' as const, submittedAt: record.submittedAt ?? now, confirmationRef: ref, blockers: [] };
      return { record: next, action: 'submitted' };
    }
    return { record: appendLog(record, 'Reconcile found no confirmation. Inspect the portal; do not retry automatically.', now), action: 'reconcile' };
  } catch (error) {
    const detail = error instanceof Error ? error.message.slice(0, 160) : 'connection error';
    return { record: appendLog(record, `Reconcile failed (${detail}). The submission stays unconfirmed; do not retry automatically.`, now), action: 'reconcile' };
  }
}

/** What to do after the app reopens: restore a draft, reconcile an interrupted attempt, or nothing. */
export function recoverSubmissionRecord(record: SubmissionRecord, now = Date.now()): { record: SubmissionRecord; action: SubmissionRecoveryAction } {
  if (record.status === 'submitting') {
    const next = { ...appendLog(record, 'The app closed during submission. Marked unconfirmed; reconcile with the portal before any retry.', now), status: 'unconfirmed' as const, unconfirmedAt: record.unconfirmedAt ?? now };
    return { record: next, action: 'reconcile' };
  }
  if (record.status === 'unconfirmed') return { record, action: 'reconcile' };
  if (record.status === 'paused' || record.status === 'draft' || record.status === 'awaiting_approval') return { record, action: 'restore_draft' };
  if (record.status === 'submitted') return { record, action: 'done' };
  return { record, action: 'none' };
}

/** True only for a confirmed submission with a real reference, time, and recorded versions. */
export const hasConfirmedSubmission = (record: SubmissionRecord): boolean =>
  record.status === 'submitted' && isRealConfirmationRef(record.confirmationRef) && record.submittedAt !== undefined && record.versions !== undefined;

/** Draft fields saved from a paused record, so a person can resume without retyping completed fields. */
export function savedDraftValues(record: SubmissionRecord): Record<string, string> {
  const out: Record<string, string> = {};
  for (const field of record.snapshot?.requiredFields ?? []) if (field.value?.trim()) out[field.id] = field.value;
  for (const answer of record.snapshot?.answers ?? []) if (answer.text?.trim()) out[answer.id] = answer.text;
  return out;
}
