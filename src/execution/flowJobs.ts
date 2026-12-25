/**
 * Helpers that connect a flow (team, role, coding) to the one durable execution ledger.
 * Mutating steps fail closed when the ledger is missing, unreadable or cannot save. Only pure reads may run without
 * a ledger job when explicitly allowed.
 */
import { executionLedger, createDurableJob, updateDurableJob } from './index';
import {
  LedgerStorageError, LedgerUnavailableError, StepOutcomeUncertainError, isMutatingOperation, operationClassFor, parseArgsPreview, storageErrorMessage,
} from './ledgerCore';
import type { DurableJob, JobBudget, JobKind, StepActionOutput, StepRunInput } from './types';

/** One line of text, clipped for the ledger (never a giant result). */
export const clipFlowText = (text: string, limit = 1500): string => {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  return clean.length > limit ? `${clean.slice(0, limit - 1)}…` : clean;
};

export interface FlowJobInput {
  id: string;
  kind: JobKind;
  title: string;
  owner?: DurableJob['owner'];
  budget?: JobBudget;
  /** True for a resumed run: the saved job continues and keeps its earlier receipts. */
  resume?: boolean;
}

export type FlowLedgerCode = 'LEDGER_UNAVAILABLE' | 'LEDGER_WRITE_FAILED' | 'JOB_NOT_FOUND' | 'STEP_BLOCKED' | 'STEP_REQUIRES_LEDGER';
export type FlowJobStartResult = { ok: true; jobId: string } | { ok: false; code: FlowLedgerCode; error: string };
export type FlowJobUpdateResult = { ok: true; jobId: string } | { ok: false; code: FlowLedgerCode; error: string };

/** Thrown when a step is held for review or its outcome was not confirmed. Mutating callers must not report success. */
export class FlowStepError extends Error {
  constructor(message: string, readonly code: string = 'STEP_BLOCKED') { super(message); this.name = 'FlowStepError'; }
}

const ledgerError = (error: unknown): { code: FlowLedgerCode; error: string } => {
  const code = error instanceof LedgerStorageError
    ? (error.code === 'LEDGER_UNAVAILABLE' ? 'LEDGER_UNAVAILABLE' : 'LEDGER_WRITE_FAILED')
    : error instanceof LedgerUnavailableError ? error.code as FlowLedgerCode : 'LEDGER_UNAVAILABLE';
  return { code, error: error instanceof Error ? error.message : String(error) };
};

/** Creates or resumes the ledger job and returns a typed result, so callers never mistake failure for success. */
export async function createOrResumeFlowJobResult(input: FlowJobInput): Promise<FlowJobStartResult> {
  try {
    const existing = await executionLedger.getJob(input.id);
    if (existing) {
      if (input.resume && (existing.status === 'paused' || existing.status === 'blocked')) {
        await executionLedger.resumeJob(input.id);
      } else {
        const updated = await executionLedger.updateJob(input.id, {
          status: 'running', activity: undefined, error: undefined,
          ...(input.resume ? { resumedAt: Date.now() } : {}),
        });
        if (!updated) throw new LedgerUnavailableError('The ledger job disappeared while it was being resumed.', 'JOB_NOT_FOUND');
      }
      return { ok: true, jobId: input.id };
    }
    await createDurableJob({
      id: input.id, kind: input.kind, title: clipFlowText(input.title, 140),
      ...(input.owner ? { owner: input.owner } : {}),
      ...(input.budget ? { budget: input.budget } : {}),
    });
    const started = await executionLedger.updateJob(input.id, { status: 'running' });
    if (!started) throw new LedgerUnavailableError('The ledger job was not saved.', 'JOB_NOT_FOUND');
    return { ok: true, jobId: input.id };
  } catch (error) {
    return { ok: false, ...ledgerError(error) };
  }
}

/** Back-compatible wrapper: returns the job id, or undefined when the ledger is unavailable. */
export async function createOrResumeFlowJob(input: FlowJobInput): Promise<string | undefined> {
  const result = await createOrResumeFlowJobResult(input);
  return result.ok ? result.jobId : undefined;
}

/** Updates durable execution state and returns a typed result. Storage failures are surfaced, never swallowed. */
export async function updateFlowJob(id: string | undefined, patch: Partial<DurableJob>): Promise<FlowJobUpdateResult> {
  if (!id) return { ok: false, code: 'JOB_NOT_FOUND', error: 'No durable ledger job is attached to this flow.' };
  try {
    const updated = await updateDurableJob(id, patch);
    if (!updated) return { ok: false, code: 'JOB_NOT_FOUND', error: 'The durable ledger job was not found.' };
    return { ok: true, jobId: id };
  } catch (error) {
    return { ok: false, ...ledgerError(error) };
  }
}

/**
 * Runs one step under the ledger. Write/send/execute/destructive/financial or unknown steps fail closed when the
 * ledger job is absent or storage is unavailable; the action is never called in that case. Only pure reads may run
 * without a ledger job (unless `step.allowUnledgeredRead === false`).
 */
export async function runFlowStep<T>(
  jobId: string | undefined,
  step: StepRunInput,
  action: () => Promise<StepActionOutput<T>>,
): Promise<T> {
  const operation = step.operationClass ?? operationClassFor(step.tool ?? 'step', parseArgsPreview(step.argsPreview));
  const mutating = isMutatingOperation(operation);
  const failClosed = (message: string, code: string): never => { throw new LedgerUnavailableError(message, code); };
  let exists = false;
  if (jobId) {
    try { exists = !!(await executionLedger.getJob(jobId)); }
    catch (error) {
      if (mutating) failClosed(`The durable execution ledger could not be read (${storageErrorMessage(error)}). This ${operation} action was not run.`, 'LEDGER_UNAVAILABLE');
      exists = false;
    }
  }
  if (!jobId || !exists) {
    if (mutating) failClosed(`This ${operation} action needs a durable execution ledger job. It was not run.`, 'STEP_REQUIRES_LEDGER');
    if (step.allowUnledgeredRead === false) failClosed('This read step needs a durable execution ledger job. It was not run.', 'STEP_REQUIRES_LEDGER');
    return (await action()).value;
  }
  const outcome = await executionLedger.runStepOnce(jobId, { ...step, operationClass: operation }, action);
  if (outcome.blocked) throw new FlowStepError(outcome.reason ?? 'This step waits for review before it can run.', 'STEP_BLOCKED');
  if (outcome.verificationFailed) {
    throw new FlowStepError(outcome.reason ?? 'The action did not show that it took effect, so it is not confirmed as done.', 'OUTCOME_UNCONFIRMED');
  }
  if (outcome.reused && outcome.value === undefined) return outcome.value as T;
  return outcome.value as T;
}

export { LedgerStorageError, LedgerUnavailableError, StepOutcomeUncertainError };
