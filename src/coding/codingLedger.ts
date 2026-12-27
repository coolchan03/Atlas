/** Shared durable ledger hooks for coding runs (audit A01). A run fails closed when the ledger cannot save state. */
import { FlowStepError, clipFlowText, createOrResumeFlowJobResult, runFlowStep, updateFlowJob } from '../execution/flowJobs';
import { hashInput, LedgerUnavailableError } from '../execution/ledgerCore';
import type { CodedFile } from './codingRole';

export interface CodingLedgerOwner { conversationId?: string; projectId?: string }

export async function beginCodingJob(task: string, owner: CodingLedgerOwner, started: number): Promise<string> {
  const id = `coding:${(owner.conversationId ?? 'task').replace(/[^\w-]/g, '_')}:${started.toString(36)}`;
  const startedJob = await createOrResumeFlowJobResult({
    id, kind: 'coding', title: `Coding: ${clipFlowText(task, 80) || 'Task'}`,
    owner: { ...(owner.conversationId ? { chatId: owner.conversationId } : {}), ...(owner.projectId ? { projectId: owner.projectId } : {}) },
    budget: { maxDurationMs: 30 * 60_000 },
  });
  if (!startedJob.ok) throw new LedgerUnavailableError(startedJob.error, startedJob.code);
  return startedJob.jobId;
}

export async function finishCodingJob(jobId: string, written: Pick<CodedFile, 'path'>[], reply: string): Promise<void> {
  const held = /Held for your approval|Needs your approval/.test(reply);
  const updated = await updateFlowJob(jobId, {
    status: held ? 'blocked' : 'done', activity: undefined,
    ...(held ? { note: 'Waiting for approval before the files are saved.' } : {}),
    result: clipFlowText(reply, 3000),
    checkpoint: { files: written.map((f) => f.path).join(', ').slice(0, 900), filesChanged: written.length },
  });
  if (!updated.ok) throw new FlowStepError(updated.error, updated.code);
}

export async function failCodingJob(jobId: string, writtenCount: number, error: unknown): Promise<void> {
  const result = await updateFlowJob(jobId, {
    status: 'failed', activity: undefined,
    error: error instanceof Error ? error.message : String(error),
    checkpoint: { filesChanged: writtenCount },
  });
  // Keep the original failure visible and also surface that the ledger could not record it, so high-risk work stops.
  if (!result.ok) {
    const original = error instanceof Error ? error.message : String(error);
    throw new LedgerUnavailableError(`${original} (The ledger could not record the failure: ${result.error})`, result.code);
  }
}

export interface CodingStepMeta { text: string; tool: string; hash: string }

/** Builds the step recorder for one coding run: each mutating step fails closed if its ledger job is missing. */
export function codingStepRecorder(ledgerJobId: string | undefined): <T>(meta: CodingStepMeta, work: () => Promise<T>, after?: (value: T) => string) => Promise<T> {
  let seq = 0;
  return <T>(meta: CodingStepMeta, work: () => Promise<T>, after?: (value: T) => string): Promise<T> => {
    seq += 1;
    const id = `coding-step-${seq}-${Date.now().toString(36)}`;
    return runFlowStep<T>(
      ledgerJobId,
      { id, title: meta.text, tool: meta.tool, argsHash: meta.hash, operationClass: 'write', irreversible: false },
      async () => {
        const value = await work();
        return { value, summary: after ? clipFlowText(after(value), 400) : clipFlowText(meta.text, 400) };
      },
    );
  };
}

export const codingStepHash = (value: string): string => hashInput(value);
