/** Shared durable ledger hooks for coding runs (audit A01). Ledger failures never stop the coding work. */
import { clipFlowText, createOrResumeFlowJob, runFlowStep, updateFlowJob } from '../execution/flowJobs';
import { hashInput } from '../execution/ledgerCore';
import type { CodedFile } from './codingRole';

export interface CodingLedgerOwner { conversationId?: string; projectId?: string }

export async function beginCodingJob(task: string, owner: CodingLedgerOwner, started: number): Promise<string> {
  const id = `coding:${(owner.conversationId ?? 'task').replace(/[^\w-]/g, '_')}:${started.toString(36)}`;
  await createOrResumeFlowJob({
    id, kind: 'coding', title: `Coding: ${clipFlowText(task, 80) || 'Task'}`,
    owner: { ...(owner.conversationId ? { chatId: owner.conversationId } : {}), ...(owner.projectId ? { projectId: owner.projectId } : {}) },
    budget: { maxDurationMs: 30 * 60_000 },
  });
  return id;
}

export async function finishCodingJob(jobId: string, written: Pick<CodedFile, 'path'>[], reply: string): Promise<void> {
  const held = /Held for your approval|Needs your approval/.test(reply);
  await updateFlowJob(jobId, {
    status: held ? 'blocked' : 'done', activity: undefined,
    ...(held ? { note: 'Waiting for approval before the files are saved.' } : {}),
    result: clipFlowText(reply, 3000),
    checkpoint: { files: written.map((f) => f.path).join(', ').slice(0, 900), filesChanged: written.length },
  });
}

export async function failCodingJob(jobId: string, writtenCount: number, error: unknown): Promise<void> {
  await updateFlowJob(jobId, {
    status: 'failed', activity: undefined,
    error: error instanceof Error ? error.message : String(error),
    checkpoint: { filesChanged: writtenCount },
  });
}

export interface CodingStepMeta { text: string; tool: string; hash: string }

/** Builds the step recorder for one coding run: each step is saved in the ledger when the job exists. */
export function codingStepRecorder(ledgerJobId: string | undefined): <T>(meta: CodingStepMeta, work: () => Promise<T>, after?: (value: T) => string) => Promise<T> {
  let seq = 0;
  return <T>(meta: CodingStepMeta, work: () => Promise<T>, after?: (value: T) => string): Promise<T> => {
    if (!ledgerJobId) return work();
    seq += 1;
    const id = `coding-step-${seq}-${Date.now().toString(36)}`;
    return runFlowStep<T>(ledgerJobId, { id, title: meta.text, tool: meta.tool, argsHash: meta.hash }, async () => {
      const value = await work();
      return { value, summary: after ? clipFlowText(after(value), 400) : clipFlowText(meta.text, 400) };
    });
  };
}

export const codingStepHash = (value: string): string => hashInput(value);
