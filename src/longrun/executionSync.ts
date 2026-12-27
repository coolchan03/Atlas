/**
 * Mirrors every long run into the shared durable execution ledger (audit A01/A03). Each document and closing pass
 * becomes a step with a completion receipt; a paused or force-closed run is shown as paused, a resumed run gets
 * `resumedAt` so it is clear which work happened before the interruption.
 */
import {
  clipText, createDurableJob, getDurableJob, hashInput, MAX_JOB_STEPS, resumeDurableJob, updateDurableJob,
} from '../execution';
import { currentBackgroundNote } from '../execution/background';
import type { CompletionReceipt, DurableJob, JobStatus, JobStep } from '../execution';
import type { LongJob } from './types';

const PASSES = [
  { key: 'overview', label: 'Write the overview' },
  { key: 'conflicts', label: 'Check documents against each other' },
  { key: 'glossary', label: 'Write the glossary' },
] as const;

export const longRunLedgerId = (jobId: string): string => `longrun:${jobId}`;

function statusFor(job: LongJob): JobStatus {
  if (job.status === 'cancelled') return 'stopped';
  if (job.status === 'done') return 'done';
  if (job.status === 'running') return 'running';
  return 'paused';
}

function unitStep(job: LongJob, unit: LongJob['units'][number], at: number): JobStep {
  const stepId = `unit:${unit.id}`;
  const result = job.results[unit.id];
  const base = { id: stepId, title: clipText(`Read ${unit.name}`, 160), tool: 'longrun_unit', attempts: 1 };
  if (!result) return { ...base, status: 'queued' };
  if (result.error) return { ...base, status: 'failed', error: clipText(result.error, 400), ...(result.summary ? { output: clipText(result.summary, 1500) } : {}) };
  const summary = result.summary ?? 'Done';
  const receipt: CompletionReceipt = {
    stepId, idempotencyKey: `longrun:${job.id}:unit:${unit.id}`, committedAt: at,
    digest: hashInput({ unitId: unit.id, summary }), summary: clipText(summary, 1500), ok: true,
  };
  return { ...base, status: 'done', receipt, output: clipText(summary, 2000) };
}

function passStep(job: LongJob, pass: typeof PASSES[number], at: number): JobStep | null {
  const value = job[pass.key];
  const attempted = value !== undefined || !!job.closingPasses?.includes(pass.key);
  if (!attempted) return null;
  const stepId = `pass:${pass.key}`;
  const base = { id: stepId, title: pass.label, tool: 'longrun_pass', attempts: 1 };
  if (value === undefined) return { ...base, status: 'skipped', output: 'No output: not enough finished summaries or the AI gave no answer.' };
  const receipt: CompletionReceipt = {
    stepId, idempotencyKey: `longrun:${job.id}:pass:${pass.key}`, committedAt: at,
    digest: hashInput({ pass: pass.key, value }), summary: clipText(value, 1500), ok: true,
  };
  return { ...base, status: 'done', receipt, output: clipText(value, 2000) };
}

/** The ledger steps for a long run: one per document plus one per closing pass. Pure. */
export function longRunSteps(job: LongJob): JobStep[] {
  const at = job.updatedAt ?? Date.now();
  const steps: JobStep[] = [...job.units.map((unit) => unitStep(job, unit, at))];
  for (const pass of PASSES) {
    const step = passStep(job, pass, at);
    if (step) steps.push(step);
  }
  return steps.slice(0, MAX_JOB_STEPS);
}

function checkpointEvidence(job: LongJob): string[] {
  const checkpoints = job.context?.checkpoints ?? [];
  if (checkpoints.length) {
    return checkpoints.slice(-12).map((checkpoint) => {
      const name = checkpoint.citations.find((c) => c.kind === 'document')?.label ?? checkpoint.unitId;
      const reference = checkpoint.citations.find((c) => c.kind === 'result')?.location ?? `longrun:${job.id}#unit:${checkpoint.unitId}`;
      return `${name}: ${clipText(checkpoint.summary, 200)} [${reference}]`;
    });
  }
  return job.units
    .filter((u) => job.results[u.id]?.summary)
    .slice(0, 12)
    .map((u) => `${u.name}: ${clipText(job.results[u.id].summary ?? '', 200)} [longrun:${job.id}#unit:${u.id}]`);
}

function ledgerMeta(job: LongJob): NonNullable<DurableJob['meta']> {
  const context = job.context;
  const latest = context?.milestones[context.milestones.length - 1];
  return {
    longRunId: job.id, privateRun: !!job.privateRun, documents: job.units.length,
    ...(context ? {
      contextCheckpoints: context.checkpoints.length,
      contextOmitted: context.omittedCheckpoints,
      modelCalls: context.usage.modelCalls,
      estimatedTokens: context.usage.estimatedTokens,
      tokenBudget: context.limits.tokenBudget,
      workUnits: context.usage.energyUnits,
      workBudget: context.limits.energyUnits,
      ...(latest ? { lastMilestone: latest.label } : {}),
    } : {}),
  };
}

function ledgerActivityLog(job: LongJob): string[] {
  const milestones = (job.context?.milestones ?? []).map((milestone) => milestone.label);
  return [...(job.activityLog ?? []), ...milestones].slice(-30);
}

function ledgerPatch(job: LongJob, steps: JobStep[], status: JobStatus): Partial<DurableJob> {
  const results = Object.values(job.results);
  const done = results.filter((r) => r.summary && !r.error).length;
  const failed = results.filter((r) => r.error).length;
  const evidence = checkpointEvidence(job);
  const owner: NonNullable<DurableJob['owner']> = {};
  if (job.conversationId) owner.chatId = job.conversationId;
  if (job.sourceProjectIds?.[0]) owner.projectId = job.sourceProjectIds[0];
  const context = job.context;
  return {
    kind: 'longrun', title: clipText(job.instruction || 'Long run', 200), status, steps, owner,
    usage: { steps: done + failed, toolCalls: 0, tokens: 0 },
    checkpointVersion: done + (job.closingPasses?.length ?? 0),
    checkpoint: {
      doneUnits: done, totalUnits: job.units.length, failedUnits: failed, updatedAt: job.updatedAt ?? Date.now(),
      ...(context ? {
        contextCheckpoints: context.checkpoints.length, contextOmitted: context.omittedCheckpoints,
        modelCalls: context.usage.modelCalls, estimatedTokens: context.usage.estimatedTokens,
      } : {}),
    },
    activity: status === 'running' ? job.activity : undefined,
    activityLog: ledgerActivityLog(job),
    note: job.note,
    error: failed ? `${failed} ${failed === 1 ? 'document' : 'documents'} could not be finished.` : undefined,
    result: job.overview ? clipText(job.overview, 2000) : undefined,
    artifact: job.reportPath,
    evidence,
    meta: ledgerMeta(job),
  };
}

/** Creates or updates the ledger job for a long run. Never throws. */
export async function syncLongRunLedger(job: LongJob): Promise<void> {
  try {
    const id = longRunLedgerId(job.id);
    const status = statusFor(job);
    const steps = longRunSteps(job);
    const existing = await getDurableJob(id);
    if (!existing) {
      await createDurableJob({
        id, kind: 'longrun', title: clipText(job.instruction || 'Long run', 200),
        background: currentBackgroundNote(), meta: ledgerMeta(job),
      });
    }
    await updateDurableJob(id, ledgerPatch(job, steps, status));
  } catch { /* the ledger is an observer; a write failure must not stop the run */ }
}

/** Called when the engine starts or resumes a run: marks it running, records the resume and enforces any grant. */
export async function beginLongRunLedger(job: LongJob): Promise<void> {
  try {
    const id = longRunLedgerId(job.id);
    const existing = await getDurableJob(id);
    if (existing) {
      if (existing.status === 'paused' || existing.status === 'blocked') {
        const grantId = existing.approval?.state === 'approved' ? existing.approval.grantId : undefined;
        await resumeDurableJob(id, grantId ? { grantId } : {});
      } else if (existing.status !== 'running') {
        await updateDurableJob(id, { status: 'running', recoveredAt: undefined, note: undefined });
      }
      await updateDurableJob(id, { attempts: existing.attempts + 1 });
    }
    await syncLongRunLedger({ ...job, status: 'running', note: undefined });
  } catch { /* never blocks the run */ }
}

/** After the app reopens: every run from the store has a ledger job, and runs the app closed are shown paused. */
export async function recoverLongRunLedger(jobs: LongJob[]): Promise<void> {
  for (const job of jobs) await syncLongRunLedger(job);
}
