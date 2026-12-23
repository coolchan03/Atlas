/**
 * Pure rules for the durable execution ledger: job records, budget checks, status changes, recovery and
 * idempotency lookups. No storage or React Native code here, so tests run without a device.
 */
import type {
  CompletionReceipt, DurableJob, JobBudget, JobKind, JobStatus, JobStep, LedgerState, StepRunInput, StepStatus,
} from './types';
import { classifyTool } from '../services/tools/toolPolicy';

export const LEDGER_STORAGE_KEY = 'atlas-execution-ledger-v1';
export const MAX_LEDGER_JOBS = 120;
export const MAX_JOB_STEPS = 120;
export const MAX_JOB_TEXT = 4000;
export const MAX_APPROVAL_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_LOG = 30;
export const GRANT_TTL_MS = 15 * 60 * 1000;
const TERMINAL: JobStatus[] = ['done', 'failed', 'stopped', 'blocked'];
const SIDE_EFFECT_RISKS = new Set(['write', 'send', 'edit', 'execute']);

export const emptyLedgerState = (): LedgerState => ({ version: 1, jobs: [], approvals: {}, grants: {} });

export const clipText = (text: string, max = MAX_JOB_TEXT): string => text.length > max ? `${text.slice(0, max)}…` : text;

/** Stable hash for tool arguments (order-independent keys), so the same call gets the same idempotency key. Pure. */
export function hashInput(value: unknown): string {
  const stable = (input: unknown): unknown => {
    if (Array.isArray(input)) return input.map(stable);
    if (input && typeof input === 'object') {
      const record = input as Record<string, unknown>;
      return Object.keys(record).sort().reduce<Record<string, unknown>>((acc, key) => { acc[key] = stable(record[key]); return acc; }, {});
    }
    return input;
  };
  let raw: string;
  try { raw = JSON.stringify(stable(value)) ?? 'null'; } catch { raw = String(value); }
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  return `${(h1 >>> 0).toString(16)}${(h2 >>> 0).toString(16)}${raw.length.toString(16)}`;
}

/** A tool call with an effect outside the model (file change, send, purchase, shell command) must run at most once in a resumed job. */
export const isSideEffectTool = (name: string, args?: Record<string, unknown>): boolean => {
  try { return SIDE_EFFECT_RISKS.has(classifyTool(name, args)); } catch { return true; }
};

const freshUsage = () => ({ steps: 0, toolCalls: 0, tokens: 0 });

/** Builds a new job record. Pure. */
export function makeJob(input: { id: string; kind: JobKind; title: string; steps?: StepRunInput[]; budget?: JobBudget; owner?: DurableJob['owner']; background?: string; meta?: DurableJob['meta'] }, now: number): DurableJob {
  const steps = (input.steps ?? []).slice(0, MAX_JOB_STEPS).map((step): JobStep => ({ id: step.id, title: clipText(step.title, 200), status: 'queued', tool: step.tool, attempts: 0 }));
  return {
    id: input.id, kind: input.kind, title: clipText(input.title, 200), status: 'queued', createdAt: now, updatedAt: now,
    steps, budget: input.budget, usage: freshUsage(), checkpointVersion: 0, attempts: 0,
    ...(input.owner ? { owner: input.owner } : {}), ...(input.background ? { background: input.background } : {}), ...(input.meta ? { meta: input.meta } : {}),
  };
}

/** True when a job has finished in a way that must not be resumed automatically. Pure. */
export const isTerminalStatus = (status: JobStatus): boolean => TERMINAL.includes(status);

/** The budget limit that stops this job, or '' when it may continue. Pure. */
export function budgetExceeded(job: DurableJob, now: number): string {
  const b = job.budget;
  if (!b) return '';
  if (b.maxSteps !== undefined && job.usage.steps >= b.maxSteps) return `Step budget reached (${b.maxSteps}).`;
  if (b.maxToolCalls !== undefined && job.usage.toolCalls >= b.maxToolCalls) return `Tool call budget reached (${b.maxToolCalls}).`;
  if (b.maxTokens !== undefined && job.usage.tokens >= b.maxTokens) return `Token budget reached (${b.maxTokens}).`;
  if (b.maxDurationMs !== undefined && now - job.createdAt >= b.maxDurationMs) return 'Time budget reached.';
  return '';
}

/** A committed receipt for the same idempotency key, if one exists. Pure. */
export const committedReceipt = (job: DurableJob, idempotencyKey: string): CompletionReceipt | undefined =>
  job.steps.find((s) => s.receipt?.ok && s.receipt.idempotencyKey === idempotencyKey)?.receipt;

export const pushLog = (job: DurableJob, label: string): string[] => [...(job.activityLog ?? []), clipText(label, 160)].slice(-MAX_LOG);
export const touch = (job: DurableJob, now: number): DurableJob => ({ ...job, updatedAt: now });

export function setStep(job: DurableJob, stepId: string, update: (step: JobStep) => JobStep): JobStep[] {
  return job.steps.map((step) => step.id === stepId ? update(step) : step);
}

export function upsertStep(job: DurableJob, step: { id: string; title: string; tool?: string }): JobStep[] {
  if (job.steps.some((s) => s.id === step.id)) return job.steps;
  if (job.steps.length >= MAX_JOB_STEPS) return job.steps;
  return [...job.steps, { id: step.id, title: clipText(step.title, 200), status: 'queued', ...(step.tool ? { tool: step.tool } : {}), attempts: 0 }];
}

/** Status changes that need a running job to stop: queued/running/paused → requested. Pure. */
export function nextStatusForControl(status: JobStatus, control: 'pause' | 'stop' | 'retry' | 'resume'): JobStatus | null {
  if (control === 'pause') return ['queued', 'running'].includes(status) ? 'paused' : null;
  if (control === 'stop') return TERMINAL.includes(status) || status === 'paused' ? (TERMINAL.includes(status) ? null : 'stopped') : 'stopped';
  if (control === 'resume') return status === 'paused' || status === 'blocked' ? 'paused' : null;
  if (control === 'retry') return status === 'failed' || status === 'stopped' ? 'queued' : null;
  return null;
}

/** After a restart: a running/queued job has no driver any more, so it is paused. Unfinished step intents are kept, never committed. Pure. */
export function recoverInterrupted(state: LedgerState, now: number): { state: LedgerState; recovered: string[]; expiredApprovals: string[] } {
  const recovered: string[] = [];
  const expiredApprovals: string[] = [];
  const approvals = { ...state.approvals };
  const jobs = state.jobs.map((job) => {
    let next = job;
    const steps = job.steps.map((step) => step.status === 'running' ? { ...step, status: 'queued' as StepStatus } : step);
    if (steps.some((s, i) => s !== job.steps[i])) next = { ...next, steps };
    if (['running', 'queued'].includes(job.status)) {
      recovered.push(job.id);
      next = {
        ...next, status: 'paused', activity: undefined, recoveredAt: now, updatedAt: now,
        note: 'Paused when the app was closed. Resume to carry on from the last saved step.',
        activityLog: pushLog(next, 'Recovered after restart'),
      };
    } else if (job.status === 'waiting_approval') {
      const requestId = job.approval?.requestId;
      recovered.push(job.id);
      if (requestId && approvals[requestId]?.state === 'waiting') {
        approvals[requestId] = { ...approvals[requestId], state: 'timed_out', answeredAt: now };
        expiredApprovals.push(requestId);
      }
      next = {
        ...next, status: 'paused', activity: undefined, recoveredAt: now, updatedAt: now,
        approval: job.approval ? { ...job.approval, state: 'timed_out', answeredAt: now } : undefined,
        note: 'Paused when the app was closed while waiting for approval. Ask again, then resume.',
        activityLog: pushLog(next, 'Approval request timed out after restart'),
      };
    }
    return next;
  });
  return { state: { ...state, jobs, approvals }, recovered, expiredApprovals };
}

/** Drops the oldest finished jobs when the ledger is too big. Pure. */
export function trimJobs(jobs: DurableJob[]): DurableJob[] {
  if (jobs.length <= MAX_LEDGER_JOBS) return jobs;
  const keep = [...jobs].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_LEDGER_JOBS);
  const ids = new Set(keep.map((j) => j.id));
  return jobs.filter((j) => ids.has(j.id));
}


export function describeJobProgress(job: DurableJob): string {
  const done = job.steps.filter((s) => s.status === 'done').length;
  const failed = job.steps.filter((s) => s.status === 'failed').length;
  const parts = [job.status.replace('_', ' '), job.steps.length ? `${done} of ${job.steps.length} steps done` : 'no steps'];
  if (failed) parts.push(`${failed} failed`);
  if (job.approval?.state === 'waiting') parts.push('waiting for approval');
  if (job.nextRetryAt) parts.push(`next try at ${new Date(job.nextRetryAt).toISOString()}`);
  return parts.join(' · ');
}

