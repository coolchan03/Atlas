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
}

/** Records what was observed after a mutating step; a missing check is stored as unverified, never as verified. */
export function resolveStepVerification(input: { tool: string; mutating: boolean; ok: boolean; summary?: string; supplied?: StepVerification }): ResolvedVerification {
  const { tool, mutating, ok, summary, supplied } = input;
  const observedEffect = supplied?.observedEffect ?? (mutating ? clipText(summary || 'The tool returned no result text.', 500) : undefined);
  const rollback = supplied?.rollback ?? (mutating ? rollbackHintFor(tool) : undefined);
  if (!ok) return { verdict: 'failed', observedEffect, rollback, detail: summary, failedCheck: false };
  if (supplied) {
    if (supplied.checked === false) return { verdict: 'unverified', observedEffect, rollback, failedCheck: false };
    if (supplied.verified) return { verdict: 'verified', observedEffect, rollback, failedCheck: false };
    return { verdict: 'failed', observedEffect, rollback, detail: supplied.detail ?? 'The action finished, but its expected result was not observed.', failedCheck: true };
  }
  return { verdict: mutating ? 'unverified' : 'not-applicable', observedEffect, rollback, failedCheck: false };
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

/** Turns one action result into a truthful receipt and, when a postcondition failed, a review hold for irreversible work. */
export async function completeStepExecution<T>(ledger: StepReceiptWriter, input: CompleteStepInput<T>): Promise<StepOnceResult<T>> {
  const { jobId, stepId, tool, irreversible, mutating, shared, out } = input;
  const ok = out.ok ?? true;
  const summary = out.summary ?? (typeof out.value === 'string' ? out.value : 'Done');
  const check = resolveStepVerification({ tool, mutating, ok, summary, ...(out.verification ? { supplied: out.verification } : {}) });
  const extras = {
    ...(check.observedEffect ? { observedEffect: check.observedEffect } : {}),
    ...(check.rollback ? { rollback: check.rollback } : {}),
    ...(out.output !== undefined ? { output: out.output } : {}),
    ...(out.outputRef !== undefined ? { outputRef: out.outputRef } : {}),
  };
  if (!ok) {
    const receipt = await ledger.recordStepReceipt(jobId, stepId, { ...shared, ok: false, summary, verification: 'failed', ...extras });
    return { reused: false, value: out.value, ...(receipt ? { receipt } : {}) };
  }
  if (!check.failedCheck) {
    const receipt = await ledger.recordStepReceipt(jobId, stepId, { ...shared, ok: true, summary, verification: check.verdict, ...extras });
    return { reused: false, value: out.value, ...(receipt ? { receipt } : {}) };
  }
  const detail = clipText(check.detail ?? 'The action finished, but its expected result was not observed.', 400);
  const receipt = await ledger.recordStepReceipt(jobId, stepId, { ...shared, ok: false, summary: detail, verification: check.verdict, ...extras });
  if (!irreversible) {
    return { reused: false, value: out.value, ...(receipt ? { receipt } : {}), verificationFailed: true, reason: detail };
  }
  const reason = `The action ran, but its outcome could not be verified (${detail}). Check whether it completed before trying again.`;
  await ledger.markPendingReconciliation(jobId, stepId, reason);
  return { reused: false, value: out.value, ...(receipt ? { receipt } : {}), verificationFailed: true, reason };
}
