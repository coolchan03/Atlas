/**
 * Runs one ledger step at most once: intent before the action, receipt after it, and a review hold when the outcome
 * is unconfirmed or cannot be saved. Kept out of ledgerCore.ts so the ledger class stays small.
 */
import type { DurableJob, StepActionContext, StepActionOutput, StepOnceResult, StepRunInput } from './types';
import {
  LedgerStorageError, REAUTH_NOTE, StepOutcomeUncertainError, actionToken, committedReceipt, isIrreversibleOperation, isSideEffectTool,
  operationClassFor, parseArgsPreview, reauthBlockerFor,
} from './ledgerRules';
import { completeStepExecution, pendingStepResult, recordStepFailure, type StepReceiptWriter } from './stepOutcome';

export interface LedgerStepHost extends StepReceiptWriter {
  getJob(id: string): Promise<DurableJob | undefined>;
  recordStepIntent(jobId: string, step: StepRunInput): Promise<void>;
  holdAfterPersistFailure(jobId: string, stepId: string, reason: string): Promise<void>;
}

function stepFlags(step: StepRunInput): { operationClass?: StepRunInput['operationClass']; sideEffect: boolean; irreversible: boolean } {
  const parsedArgs = parseArgsPreview(step.argsPreview);
  const operationClass = step.operationClass ?? (step.tool ? operationClassFor(step.tool, parsedArgs) : undefined);
  // A generic step with no tool is a safe local step. A named tool uses its own side-effect rule unless the caller set one.
  const sideEffect = operationClass ? operationClass !== 'read' : (step.tool ? isSideEffectTool(step.tool, parsedArgs) : false);
  const irreversible = step.irreversible ?? (operationClass
    ? (step.tool ? isIrreversibleOperation(operationClass, step.tool, parsedArgs) : operationClass !== 'read' && operationClass !== 'write')
    : false);
  return { ...(operationClass ? { operationClass } : {}), sideEffect, irreversible };
}

async function holdUncertain(host: LedgerStepHost, input: { jobId: string; stepId: string; message: string; cause: unknown }): Promise<never> {
  await host.holdAfterPersistFailure(input.jobId, input.stepId, input.message);
  throw new StepOutcomeUncertainError(input.message, input.cause);
}

async function handleStepError(host: LedgerStepHost, input: { jobId: string; stepId: string; error: unknown }): Promise<never> {
  const { jobId, stepId, error } = input;
  if (error instanceof LedgerStorageError) {
    return holdUncertain(host, {
      jobId, stepId, cause: error,
      message: `The action ran, but its result could not be saved to the durable ledger (${error.message}). Check whether it completed before trying again.`,
    });
  }
  try {
    await recordStepFailure(host, { jobId, stepId, error });
  } catch (failureError) {
    if (failureError instanceof LedgerStorageError) {
      return holdUncertain(host, {
        jobId, stepId, cause: failureError,
        message: `The action started, but its outcome could not be saved to the durable ledger (${failureError.message}). Check whether it completed before trying again.`,
      });
    }
    throw failureError;
  }
  throw error;
}

/** Runs a step at most once. A prior committed receipt is returned and the action is not called again. */
export async function runLedgerStepOnce<T>(host: LedgerStepHost, input: {
  jobId: string; step: StepRunInput; action: (context: StepActionContext) => Promise<StepActionOutput<T>>;
}): Promise<StepOnceResult<T>> {
  const { jobId, step, action } = input;
  const job = await host.getJob(jobId);
  if (!job) throw new Error('This job is no longer in the ledger.');
  const key = step.idempotencyKey ?? `${jobId}:${step.id}`;
  const blocked = await pendingStepResult<T>(host, { jobId, job, stepId: step.id });
  if (blocked) return blocked;
  const reauth = reauthBlockerFor(job, step);
  if (reauth.required) return { reused: false, blocked: true, needsReauthorization: true, reason: reauth.reason ?? REAUTH_NOTE };
  const done = committedReceipt(job, key) ?? (step.receiptKey ? committedReceipt(job, step.receiptKey) : undefined);
  if (done) return { reused: true, receipt: done };
  const token = step.idempotencyToken ?? actionToken(jobId, key, step.tool ?? 'step');
  const flags = stepFlags(step);
  await host.recordStepIntent(jobId, {
    ...step, irreversible: flags.irreversible, ...(flags.operationClass ? { operationClass: flags.operationClass } : {}),
    idempotencyKey: key, idempotencyToken: token,
  });
  const shared = { idempotencyKey: key, idempotencyToken: token, ...(step.receiptKey ? { receiptKey: step.receiptKey } : {}) };
  const context: StepActionContext = { jobId, stepId: step.id, idempotencyKey: key, idempotencyToken: token };
  try {
    const out = await action(context);
    return await completeStepExecution(host, {
      jobId, stepId: step.id, tool: step.tool ?? 'step', irreversible: flags.irreversible, mutating: flags.sideEffect, shared, out,
    });
  } catch (error) {
    return handleStepError(host, { jobId, stepId: step.id, error });
  }
}
