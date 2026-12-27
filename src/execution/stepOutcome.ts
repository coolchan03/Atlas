/**
 * Completion handling for one ledger step: postcondition checks, receipts and review holds. Kept out of the persisted
 * ledger class so each branch is small and testable. Nothing here runs a tool; it only records what happened.
 */
import type {
  CompletionReceipt, DurableJob, ReceiptVerification, StepActionOutput, StepOnceResult, StepVerification,
} from './types';
import { RECONCILE_NOTE, clipText, intentIrreversible, uncertainStepFor } from './ledgerRules';
import { rollbackHintFor } from './outcomeVerification';

export interface StepReceiptInput {
  idempotencyKey: string;
  receiptKey?: string;
  idempotencyToken?: string;
  summary: string;
  ok: boolean;
  output?: string;
  outputRef?: string;
  verification?: ReceiptVerification;
  observedEffect?: string;
  rollback?: string;
  /** When set, the receipt and the pending-review hold are saved in the same ledger write. */
  pendingReason?: string;
}

export interface StepReceiptWriter {
  recordStepReceipt(jobId: string, stepId: string, input: StepReceiptInput): Promise<CompletionReceipt | undefined>;
  markPendingReconciliation(jobId: string, stepId: string, reason?: string): Promise<void>;
  failStep(jobId: string, stepId: string, error: string): Promise<void>;
}

/** Records a thrown step safely: an irreversible action stops for review, while a safe step becomes a retryable failure. */
export async function recordStepFailure(
  ledger: Pick<StepReceiptWriter, 'markPendingReconciliation' | 'failStep'> & { getJob(id: string): Promise<DurableJob | undefined> },
  failure: { jobId: string; stepId: string; error: unknown },
): Promise<void> {
  const message = failure.error instanceof Error ? failure.error.message : String(failure.error);
  const current = await ledger.getJob(failure.jobId);
  const recorded = current?.steps.find((s) => s.id === failure.stepId);
  if (recorded?.intent && intentIrreversible(recorded.intent)) {
    // The action started and then failed or was interrupted. Its external outcome is unknown, so never retry it blindly.
    await ledger.markPendingReconciliation(failure.jobId, failure.stepId, `The action stopped with an error after it started (${clipText(message, 200)}). Its outcome is unknown. Check whether it completed before trying again.`);
    return;
  }
  await ledger.failStep(failure.jobId, failure.stepId, message);
}

/** Returns a blocked result when an earlier uncertain external action must be reviewed first. */
export async function pendingStepResult<T>(
  ledger: Pick<StepReceiptWriter, 'markPendingReconciliation'>,
  input: { jobId: string; job: DurableJob; stepId: string },
): Promise<StepOnceResult<T> | null> {
  const uncertain = uncertainStepFor(input.job, input.stepId); // reviewed steps never replay
  if (!uncertain) return null;
  const reason = uncertain.pendingReason ?? RECONCILE_NOTE;
  if (uncertain.status !== 'pending_reconciliation') await ledger.markPendingReconciliation(input.jobId, uncertain.id, reason);
  return { reused: false, blocked: true, reason };
}

interface ResolvedVerification {
  verdict: ReceiptVerification;
  observedEffect?: string;
  rollback?: string;
  detail?: string;
  /** True when a real postcondition check ran and reported that the expected result was not observed. */
  failedCheck: boolean;
  /** True when success was only claimed (reported text) or no proof was available. */
  unconfirmed: boolean;
}

function verdictFromSupplied(supplied: StepVerification): ResolvedVerification['verdict'] {
  if (supplied.status) return supplied.status;
  if (supplied.verified) return 'verified';
  if (supplied.reportedSuccess) return 'reported-success';
  if (supplied.checked === false) return 'unverified';
  return 'failed';
}

/** Records what was observed after a mutating step; claims stay reported-success and never become verified. */
export function resolveStepVerification(input: {
  tool: string; mutating: boolean; irreversible?: boolean; ok: boolean; summary?: string; supplied?: StepVerification;
}): ResolvedVerification {
  const { tool, mutating, ok, summary, supplied } = input;
  const observedEffect = supplied?.observedEffect ?? (mutating ? clipText(summary || 'The tool returned no result text.', 500) : undefined);
  const rollback = supplied?.rollback ?? (mutating ? rollbackHintFor(tool) : undefined);
  if (!ok) return { verdict: 'failed', observedEffect, rollback, detail: summary, failedCheck: false, unconfirmed: false };
  if (supplied) {
    const verdict = verdictFromSupplied(supplied);
    if (verdict === 'verified') return { verdict, observedEffect, rollback, failedCheck: false, unconfirmed: false };
    if (verdict === 'failed') {
      return {
        verdict, observedEffect, rollback, failedCheck: true, unconfirmed: true,
        detail: supplied.detail ?? 'The action finished, but its expected result was not observed.',
      };
    }
    const detail = supplied.detail ?? (verdict === 'reported-success'
      ? 'The tool reported success, but no independent postcondition check confirmed it.'
      : verdict === 'unknown'
        ? 'The verification check could not run, so the outcome is unknown.'
        : 'No independent verification was recorded for this action.');
    return { verdict, observedEffect, rollback, detail, failedCheck: false, unconfirmed: true };
  }
  if (!mutating) return { verdict: 'not-applicable', observedEffect, rollback, failedCheck: false, unconfirmed: false };
  return {
    verdict: 'unverified', observedEffect, rollback, failedCheck: false, unconfirmed: true,
    detail: 'No independent verification was recorded for this action.',
  };
}

function holdReason(verdict: ReceiptVerification, detail: string): string {
  if (verdict === 'reported-success') {
    return `The action reported success, but no independent check confirmed it (${clipText(detail, 240)}). Check whether it completed before trying again.`;
  }
  return `The action ran, but its outcome is not confirmed (${clipText(detail, 240)}). Check whether it completed before trying again.`;
}

export interface CompleteStepInput<T> {
  jobId: string;
  stepId: string;
  tool: string;
  irreversible: boolean;
  mutating: boolean;
  shared: { idempotencyKey: string; idempotencyToken?: string; receiptKey?: string };
  out: StepActionOutput<T>;
}

type ReceiptExtras = Pick<StepReceiptInput, 'observedEffect' | 'rollback' | 'output' | 'outputRef'>;

interface ReviewInput<T> {
  input: CompleteStepInput<T>;
  check: ResolvedVerification;
  extras: ReceiptExtras;
  failed: boolean;
}

async function recordReviewOutcome<T>(ledger: StepReceiptWriter, review: ReviewInput<T>): Promise<StepOnceResult<T>> {
  const { input, check, extras, failed } = review;
  const { jobId, stepId, irreversible, shared, out } = input;
  const detail = clipText(
    check.detail ?? (failed ? 'The action finished, but its expected result was not observed.' : 'No independent verification was recorded for this action.'),
    400,
  );
  if (failed && !irreversible) {
    const receipt = await ledger.recordStepReceipt(jobId, stepId, { ...shared, ok: false, summary: detail, verification: 'failed', ...extras });
    return { reused: false, value: out.value, ...(receipt ? { receipt } : {}), verificationFailed: true, reason: detail, outcomeStatus: 'failed' };
  }
  const reason = failed
    ? `The action ran, but its outcome could not be verified (${detail}). Check whether it completed before trying again.`
    : holdReason(check.verdict, detail);
  const verification = failed ? 'failed' : check.verdict;
  const receipt = await ledger.recordStepReceipt(jobId, stepId, {
    ...shared, ok: false, summary: detail, verification, pendingReason: reason, ...extras,
  });
  return {
    reused: false, value: out.value, ...(receipt ? { receipt } : {}),
    verificationFailed: true, reason, outcomeStatus: verification,
  };
}

/** Turns one action result into a truthful receipt; claimed or unknown irreversible work is held for review in one write. */
export async function completeStepExecution<T>(ledger: StepReceiptWriter, input: CompleteStepInput<T>): Promise<StepOnceResult<T>> {
  const { jobId, stepId, tool, irreversible, mutating, shared, out } = input;
  const ok = out.ok ?? true;
  const summary = out.summary ?? (typeof out.value === 'string' ? out.value : 'Done');
  const check = resolveStepVerification({ tool, mutating, irreversible, ok, summary, ...(out.verification ? { supplied: out.verification } : {}) });
  const extras = {
    ...(check.observedEffect ? { observedEffect: check.observedEffect } : {}),
    ...(check.rollback ? { rollback: check.rollback } : {}),
    ...(out.output !== undefined ? { output: out.output } : {}),
    ...(out.outputRef !== undefined ? { outputRef: out.outputRef } : {}),
  };
  if (!ok) {
    const receipt = await ledger.recordStepReceipt(jobId, stepId, { ...shared, ok: false, summary, verification: 'failed', ...extras });
    return { reused: false, value: out.value, ...(receipt ? { receipt } : {}), outcomeStatus: 'failed' };
  }
  // A plain "unverified" means no verifier exists for this tool; the receipt says so and the real result is returned.
  // Claims (reported-success), unknown checks and failed checks still hold an irreversible step for review.
  if (check.failedCheck || (check.unconfirmed && irreversible && check.verdict !== 'unverified')) {
    return recordReviewOutcome(ledger, { input, check, extras, failed: check.failedCheck });
  }
  const receipt = await ledger.recordStepReceipt(jobId, stepId, { ...shared, ok: true, summary, verification: check.verdict, ...extras });
  return { reused: false, value: out.value, ...(receipt ? { receipt } : {}), outcomeStatus: check.verdict };
}
