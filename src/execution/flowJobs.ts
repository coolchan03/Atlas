/**
 * Small helpers that connect a flow (team, role, coding) to the one durable execution ledger.
 * Every helper is safe: a ledger failure never stops the real work.
 */
import { executionLedger, createDurableJob, updateDurableJob } from './index';
import type { DurableJob, JobBudget, JobKind, StepRunInput } from './types';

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

/** Creates the ledger job, or resumes the saved one. Returns the id; undefined when the ledger is unavailable. */
export async function createOrResumeFlowJob(input: FlowJobInput): Promise<string | undefined> {
  try {
    const existing = await executionLedger.getJob(input.id);
    if (existing) {
      if (input.resume && (existing.status === 'paused' || existing.status === 'blocked')) {
        await executionLedger.resumeJob(input.id);
      } else {
        await executionLedger.updateJob(input.id, {
          status: 'running',
          activity: undefined,
          error: undefined,
          ...(input.resume ? { resumedAt: Date.now() } : {}),
        });
      }
      return input.id;
    }
    await createDurableJob({
      id: input.id,
      kind: input.kind,
      title: clipFlowText(input.title, 140),
      ...(input.owner ? { owner: input.owner } : {}),
      ...(input.budget ? { budget: input.budget } : {}),
    });
    await executionLedger.updateJob(input.id, { status: 'running' });
    return input.id;
  } catch {
    return undefined;
  }
}

/** Updates the job and ignores ledger errors, so bookkeeping never breaks the flow. */
export async function updateFlowJob(id: string | undefined, patch: Partial<DurableJob>): Promise<void> {
  if (!id) return;
  try { await updateDurableJob(id, patch); } catch { /* ledger bookkeeping only */ }
}

/** Runs one step under the ledger when the job exists; a missing ledger falls back to running the work directly. */
export async function runFlowStep<T>(
  jobId: string | undefined,
  step: StepRunInput,
  action: () => Promise<{ value: T; summary?: string; output?: string; outputRef?: string; ok?: boolean }>,
): Promise<T> {
  if (jobId) {
    let exists = false;
    try { exists = !!(await executionLedger.getJob(jobId)); } catch { exists = false; }
    if (exists) {
      const outcome = await executionLedger.runStepOnce(jobId, step, action);
      if (outcome.blocked) throw new Error(outcome.reason ?? 'This step waits for review before it can run.');
      return outcome.value as T;
    }
  }
  return (await action()).value;
}
