/**
 * Pure rules for the durable execution ledger: job records, budget checks, status changes, recovery and
 * idempotency lookups. No storage or React Native code here, so tests run without a device.
 */
import type {
  ApprovalRecord, CompletionReceipt, DurableJob, JobBudget, JobKind, JobStatus, JobStep, LedgerState, OperationClass, ReconciliationItem, ScopedGrant, StepIntent, StepPermission,
  StepReauthorization, StepRunInput, StepStatus,
} from './types';
import { classifyTool, needsApproval } from '../services/tools/toolPolicy';

/** A durable ledger write failed (quota, permission or storage error). Mandatory state must not silently continue. */
export class LedgerStorageError extends Error {
  code: string;
  constructor(message: string, readonly cause?: unknown, code = 'LEDGER_WRITE_FAILED') {
    super(message); this.name = 'LedgerStorageError'; this.code = code;
  }
}

/** The ledger cannot be used for a mutating action: no job, unreadable storage or a failed creation. */
export class LedgerUnavailableError extends Error {
  constructor(message: string, readonly code = 'LEDGER_UNAVAILABLE') { super(message); this.name = 'LedgerUnavailableError'; }
}

/** An action ran, but its receipt or reconciliation hold could not be written. Treat the outcome as unknown. */
export class StepOutcomeUncertainError extends Error {
  code = 'OUTCOME_UNCERTAIN';
  constructor(message: string, readonly cause?: unknown) { super(message); this.name = 'StepOutcomeUncertainError'; }
}

export const storageErrorMessage = (error: unknown): string => error instanceof Error ? error.message : String(error);

/** Deep copy of the bounded ledger state, used to roll back in-memory changes when persistence fails. */
export function cloneLedgerState(state: LedgerState): LedgerState {
  return {
    version: 1,
    jobs: state.jobs.map((job) => ({ ...job, steps: job.steps.map((step) => ({ ...step })) })),
    approvals: { ...state.approvals },
    grants: Object.fromEntries(Object.entries(state.grants).map(([id, grant]) => [id, { ...grant }])),
  };
}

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

export const RECONCILE_NOTE = 'Stopped for review: an external action may have completed before the app closed. Check it and record the outcome before resuming.';
export const REAUTH_NOTE = 'A fresh approval from the person is needed before this irreversible action can run again after a restart.';

export const actionToken = (jobId: string, key: string, tool: string): string => `op-${hashInput({ jobId, key, tool }).slice(0, 16)}`;

/** The actor label for a job: the agent and chat when known, else the project, else the person. */
export function actorForOwner(owner?: DurableJob['owner']): string {
  const parts = [owner?.agentId ? `agent:${owner.agentId}` : '', owner?.chatId ? `chat:${owner.chatId}` : ''].filter(Boolean);
  if (parts.length) return parts.join('|');
  if (owner?.projectId) return `project:${owner.projectId}`;
  return 'user';
}

/** Parses a clipped argument preview, or returns undefined when it is not a JSON object. */
export function parseArgsPreview(preview?: string): Record<string, unknown> | undefined {
  if (!preview) return undefined;
  try {
    const parsed = JSON.parse(preview);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : undefined;
  } catch { return undefined; }
}

/** Risk class of a tool call; unknown tools are treated as writes that need approval. */
export function riskFor(tool: string, args?: Record<string, unknown>): string {
  try { return classifyTool(tool, args); } catch { return 'write'; }
}

/** Permission context for a step: policy when no approval is needed, an explicit approval when one exists, else unknown. */
export function permissionFor(tool: string, args: Record<string, unknown> | undefined, job: DurableJob): StepPermission {
  const risk = riskFor(tool, args);
  let needs = true;
  try { needs = needsApproval(risk as Parameters<typeof needsApproval>[0]); } catch { needs = true; }
  const approval = job.approval && job.approval.tool === tool && job.approval.state === 'approved' ? job.approval : undefined;
  const source: StepPermission['source'] = !needs ? 'policy' : approval ? 'approval' : 'unknown';
  return {
    risk, needsApproval: needs, source,
    ...(approval ? { approvalRequestId: approval.requestId } : {}),
    ...(approval?.grantId ? { grantId: approval.grantId } : {}),
  };
}

/** Stable key for one action across retries and restarts: the canonical receipt key, or tool + argument hash. */
export function canonicalKeyFor(action: { receiptKey?: string; tool?: string; argsHash?: string }): string {
  if (action.receiptKey) return `receipt:${action.receiptKey}`;
  return `tool:${action.tool ?? 'step'}:${action.argsHash ?? ''}`;
}

/**
 * True when an earlier irreversible step with the same action key was reconciled as not committed and no fresh
 * approval has been recorded since. The step must not run again until a person re-authorizes it.
 */
export function reauthBlockerFor(
  job: DurableJob,
  step: Pick<StepRunInput, 'id' | 'tool' | 'receiptKey' | 'argsHash'>,
): { required: boolean; stepId?: string; reason?: string } {
  const key = canonicalKeyFor({ receiptKey: step.receiptKey, tool: step.tool, argsHash: step.argsHash ?? hashInput({ step: step.id }) });
  for (const existing of job.steps) {
    if (!existing.intent) continue;
    const needsReauth = existing.reauthRequired === true || (existing.reconciledOutcome === 'not_committed' && intentIrreversible(existing.intent));
    if (!needsReauth) continue;
    const sameStep = existing.id === step.id;
    const sameAction = canonicalKeyFor(existing.intent) === key;
    if (!sameStep && !sameAction) continue;
    const auth = job.reauthorizations?.[canonicalKeyFor(existing.intent)];
    if (auth && auth.authorizedAt >= (existing.reconciledAt ?? 0)) continue;
    return { required: true, stepId: existing.id, reason: existing.reauthReason ?? REAUTH_NOTE };
  }
  return { required: false };
}

/** Records a fresh approval for one canonical action key and clears the matching re-auth flags. Pure helper. */
export function withReauthorization(job: DurableJob, key: string, auth: StepReauthorization): DurableJob {
  return {
    ...job,
    steps: job.steps.map((step) => step.intent && canonicalKeyFor(step.intent) === key && step.reauthRequired
      ? { ...step, reauthRequired: false, reauthReason: undefined } : step),
    reauthorizations: { ...(job.reauthorizations ?? {}), [key]: auth },
    updatedAt: auth.authorizedAt,
  };
}

/** Adds the tool-gate approval recorded while a step ran to that step's stored permission context. */
export function enrichPermission(intent: StepIntent | undefined, approvals: Record<string, ApprovalRecord>, jobId: string): StepIntent | undefined {
  if (!intent?.permission?.needsApproval || intent.permission.source === 'approval' || !intent.tool) return intent;
  const approval = Object.values(approvals)
    .filter((a) => a.state === 'approved' && a.tool === intent.tool && a.jobId === jobId && (a.answeredAt ?? a.requestedAt) >= intent.recordedAt)
    .sort((a, b) => (b.answeredAt ?? 0) - (a.answeredAt ?? 0))[0];
  if (!approval) return intent;
  return {
    ...intent,
    permission: { ...intent.permission, source: 'approval', approvalRequestId: approval.requestId, ...(approval.grantId ? { grantId: approval.grantId } : {}) },
  };
}

export interface ReauthorizationInput {
  jobId: string;
  stepId: string;
  now: number;
  evidence?: { grantId?: string; approvalRequestId?: string; confirmedByUser?: boolean; note?: string };
}

type ReauthEvidence = NonNullable<ReauthorizationInput['evidence']>;

type ReauthEvidenceResult = { confirmation: StepReauthorization['confirmation']; approvalRequestId?: string; grantId?: string };

function approvalReauth(state: LedgerState, input: { jobId: string; tool: string; requestId: string; now: number }): ReauthEvidenceResult {
  const { jobId, tool, requestId, now } = input;
  const record = state.approvals[requestId];
  if (!record || record.state !== 'approved' || record.tool !== tool || (record.jobId && record.jobId !== jobId)) {
    throw new Error('That approval is not a fresh approval for this action.');
  }
  if (record.grantId && state.grants[record.grantId]) state.grants[record.grantId] = { ...state.grants[record.grantId], usedAt: state.grants[record.grantId].usedAt ?? now };
  return { confirmation: 'approval', approvalRequestId: record.requestId, ...(record.grantId ? { grantId: record.grantId } : {}) };
}

function grantReauth(state: LedgerState, input: { jobId: string; tool: string; grantId: string; now: number }): ReauthEvidenceResult {
  const { jobId, tool, grantId, now } = input;
  const grant = state.grants[grantId];
  if (!grant || grant.tool !== tool || (grant.jobId && grant.jobId !== jobId) || (grant.expiresAt !== undefined && grant.expiresAt < now)) {
    throw new Error('That approval grant is not valid for this action.');
  }
  grant.usedAt = grant.usedAt ?? now;
  const requestId = Object.values(state.approvals).find((a) => a.grantId === grant.id)?.requestId;
  return { confirmation: 'grant', grantId: grant.id, ...(requestId ? { approvalRequestId: requestId } : {}) };
}

function resolveReauthEvidence(state: LedgerState, input: { jobId: string; tool: string; evidence: ReauthEvidence; now: number }): ReauthEvidenceResult {
  const { jobId, tool, evidence, now } = input;
  if (evidence.approvalRequestId) return approvalReauth(state, { jobId, tool, requestId: evidence.approvalRequestId, now });
  if (evidence.grantId) return grantReauth(state, { jobId, tool, grantId: evidence.grantId, now });
  if (evidence.confirmedByUser === true) return { confirmation: 'user' };
  throw new Error(REAUTH_NOTE);
}

/**
 * Validates a fresh approval for one irreversible step a person marked not completed and returns the updated job.
 * Accepts an approved approval request, a valid scoped grant, or direct user confirmation; anything else throws.
 */
export function applyStepReauthorization(state: LedgerState, input: ReauthorizationInput): DurableJob | undefined {
  const job = state.jobs.find((j) => j.id === input.jobId);
  const step = job?.steps.find((s) => s.id === input.stepId);
  const intent = step?.intent;
  if (!job || !step || !intent) { if (!job) return undefined; throw new Error('This step has no saved intent to re-authorize.'); }
  if (!intentIrreversible(intent)) throw new Error('Only irreversible actions need re-authorization.');
  if (!(step.reauthRequired || step.reconciledOutcome === 'not_committed')) throw new Error('This action does not need re-authorization.');
  const evidence = input.evidence ?? {};
  const valid = resolveReauthEvidence(state, { jobId: input.jobId, tool: intent.tool, evidence, now: input.now });
  const auth: StepReauthorization = {
    authorizedAt: input.now, confirmation: valid.confirmation,
    ...(valid.approvalRequestId ? { approvalRequestId: valid.approvalRequestId } : {}), ...(valid.grantId ? { grantId: valid.grantId } : {}),
    ...(evidence.note ? { note: clipText(evidence.note, 200) } : {}),
  };
  const updated = withReauthorization(touch(job, input.now), canonicalKeyFor(intent), auth);
  return { ...updated, activityLog: pushLog(job, `Re-authorized: ${intent.tool}`) };
}

/** Builds the stored intent for one step: exact actor, permission context, precondition and idempotency token. */
export function buildStepIntent(job: DurableJob, step: StepRunInput, ctx: { idempotencyKey: string; idempotencyToken: string; irreversible: boolean; now: number }): StepIntent {
  const tool = step.tool ?? 'step';
  const argsPreview = step.argsPreview ? clipText(step.argsPreview, 300) : undefined;
  const argsHash = step.argsHash ?? hashInput({ step: step.id });
  const parsedArgs = parseArgsPreview(argsPreview);
  const operationClass = step.operationClass ?? operationClassFor(tool, parsedArgs);
  return {
    tool, argsHash, idempotencyKey: ctx.idempotencyKey, idempotencyToken: ctx.idempotencyToken, irreversible: ctx.irreversible, operationClass, recordedAt: ctx.now,
    actor: step.actor ?? actorForOwner(job.owner), permission: step.permission ?? permissionFor(tool, parsedArgs, job),
    precondition: step.precondition ?? { summary: `Job ${job.status} with ${job.steps.length} recorded steps before ${tool} ran.`, checkedAt: ctx.now, argsHash },
    ...(step.receiptKey ? { receiptKey: step.receiptKey } : {}), ...(argsPreview ? { argsPreview } : {}),
  };
}

/** Pending reconciliation rows for one job, with the actor, risk, observed effect and rollback hint. */
export function pendingReconciliationItems(job: DurableJob): ReconciliationItem[] {
  return job.steps.filter((s) => s.status === 'pending_reconciliation').map((s) => ({
    jobId: job.id, stepId: s.id, title: s.title, tool: s.intent?.tool ?? s.tool ?? 'step',
    ...(s.intent?.idempotencyToken ? { idempotencyToken: s.intent.idempotencyToken } : {}),
    ...(s.pendingReason ? { reason: s.pendingReason } : {}), ...(s.intent ? { recordedAt: s.intent.recordedAt } : {}),
    ...(s.intent?.actor ? { actor: s.intent.actor } : {}), ...(s.intent?.permission?.risk ? { risk: s.intent.permission.risk } : {}),
    ...(s.receipt?.observedEffect || s.output ? { observedEffect: clipText(s.receipt?.observedEffect ?? s.output ?? '', 500) } : {}),
    ...(s.receipt?.rollback ? { rollback: s.receipt.rollback } : {}),
    ...(s.reauthRequired ? { reauthRequired: true } : {}),
  }));
}

/** Issues one scoped approval grant tied to an approved request and tool. */
export function issueGrant(state: LedgerState, input: { requestId: string; tool: string; scope: string; jobId?: string; now: number; sequence: number }): ScopedGrant {
  const id = `grant-${input.now.toString(36)}-${input.sequence.toString(36)}-${hashInput({ requestId: input.requestId, tool: input.tool, scope: input.scope }).slice(0, 8)}`;
  const grant: ScopedGrant = { id, jobId: input.jobId ?? '', tool: input.tool, scope: input.scope, issuedAt: input.now, expiresAt: input.now + GRANT_TTL_MS };
  state.grants[id] = grant;
  return grant;
}

/** Applies a person's review of an uncertain step: committed saves a receipt, not committed unlocks only after re-auth. */
export function applyReconciliation(job: DurableJob, input: { stepId: string; committed: boolean; summary?: string; now: number }): DurableJob | undefined {
  const step = job.steps.find((s) => s.id === input.stepId);
  if (!step) return job;
  const intent = step.intent;
  const receiptKey = intent?.receiptKey ?? intent?.idempotencyKey ?? `reconcile:${job.id}:${input.stepId}`;
  const summary = clipText(input.summary ?? (input.committed ? 'Confirmed completed after review.' : 'Confirmed not completed after review.'), 1500);
  const receipt: CompletionReceipt = {
    stepId: input.stepId, idempotencyKey: receiptKey, committedAt: input.now, ok: input.committed, reconciled: true,
    ...(intent?.idempotencyToken ? { idempotencyToken: intent.idempotencyToken } : {}),
    summary, digest: hashInput({ idempotencyKey: receiptKey, summary, ok: input.committed, reconciled: true }),
    verification: input.committed ? 'verified' : 'failed', observedEffect: summary,
    ...(intent?.actor ? { actor: intent.actor } : {}),
  };
  const needsReauth = !input.committed && !!intent && intentIrreversible(intent);
  const steps = setStep(job, input.stepId, (s): JobStep => ({
    ...s, status: input.committed ? 'done' : 'failed', receipt, finishedAt: input.now,
    error: input.committed ? undefined : (needsReauth ? 'Action confirmed not completed. A fresh approval is needed before it can run again.' : 'Action confirmed not completed. It can be tried again.'),
    pendingReason: undefined, reconciledAt: input.now, reconciledOutcome: input.committed ? 'committed' : 'not_committed',
    ...(needsReauth ? { reauthRequired: true, reauthReason: REAUTH_NOTE } : { reauthRequired: undefined, reauthReason: undefined }),
  }));
  const stillPending = steps.some((s) => s.status === 'pending_reconciliation');
  return touch({
    ...job, steps, status: stillPending ? 'blocked' : 'paused', activity: undefined,
    note: stillPending ? RECONCILE_NOTE : (needsReauth ? 'Action outcome recorded. A fresh approval is needed before this irreversible action can run again.' : 'Action outcome recorded. Resume to continue.'),
    activityLog: pushLog(job, input.committed ? `Reviewed: ${step.title} completed` : `Reviewed: ${step.title} did not complete`),
  }, input.now);
}

/** A pending review step, or an earlier uncertain irreversible attempt of this step, that must stop a replay. */
export function uncertainStepFor(job: DurableJob, stepId: string): JobStep | undefined {
  const pending = job.steps.find((s) => s.status === 'pending_reconciliation');
  if (pending) return pending;
  return job.steps.find((s) => s.id === stepId && !s.receipt && s.status !== 'failed' && !!s.intent && intentIrreversible(s.intent));
}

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

/** Names that are external or financial even when a tool is unknown or has no action argument. */
const IRREVERSIBLE_NAME = /(send|email|mail|message|payment|pay\b|purchase|order|transfer|withdraw|trade|refund|invoice|billing|charge|payout|delete|remove|submit|apply|publish|upload|outreach)/i;

const DESTRUCTIVE_NAME = /(^|[_\s-])(delete|remove|unlink|rmdir|destroy|erase|wipe|drop|truncate|revoke)([_\s-]|$)|^(?:rm|del)\b/i;
const FINANCIAL_NAME = /payment|\bpay\b|purchase|\border\b|transfer|withdraw|trade|refund|invoice|billing|charge|payout|bank|tax.*(?:submit|file|payment)|propose_(?:actions|line_values|categorizations|journal|tax)/i;
const SEND_OPERATION = /(?:^|[_\s-])(send|email|mail|message|post|publish|upload|share|outreach|submit|reply)(?:[_\s-]|$)|^github_(?:create|comment|merge|post|push|upload|publish|open_pr|run_workflow|write)/i;
const EXECUTE_OPERATION = /(?:^|[_\s-])(execute|exec|shell|bash|powershell|cmd|subprocess|ssh|git_push|git_commit|git_merge)(?:[_\s-]|$)|^(?:run_shell|run_code|run_checks|debug_code|ssh_exec|ssh_transfer)$/i;

/** Explicit operation class for fail-closed ledger decisions. Reads include network and sensitive reads. */
export function operationClassFor(tool: string, args?: Record<string, unknown>, explicit?: OperationClass): OperationClass {
  if (explicit) return explicit;
  const name = String(tool ?? '');
  if (name === 'email' && args === undefined) return 'send';
  const risk = riskFor(name, args);
  if (risk === 'read' || risk === 'network' || risk === 'sensitive-read') return 'read';
  if (DESTRUCTIVE_NAME.test(name)) return 'destructive';
  if (FINANCIAL_NAME.test(name)) return 'financial';
  if (risk === 'send') return 'send';
  if (risk === 'execute' || EXECUTE_OPERATION.test(name)) return 'execute';
  if (risk === 'edit') return 'write';
  if (SEND_OPERATION.test(name)) return 'send';
  return 'write';
}

/** True for every operation class that must never run without a durable ledger job. */
export const isMutatingOperation = (operation: OperationClass): boolean => operation !== 'read';

/** Irreversible classes must not replay after an uncertain crash; write_file-style code edits are reversible writes. */
export function isIrreversibleOperation(operation: OperationClass, tool: string, args?: Record<string, unknown>): boolean {
  if (operation === 'send' || operation === 'execute' || operation === 'destructive' || operation === 'financial') return true;
  if (operation === 'read') return false;
  return isIrreversibleTool(tool, args);
}

/** True when an interrupted step with this saved intent must wait for review instead of rerunning after a restart. */
export function intentNeedsReview(intent: Pick<StepIntent, 'tool' | 'irreversible' | 'operationClass' | 'argsPreview'>): boolean {
  if (intentIrreversible(intent)) return true;
  const operation = intent.operationClass ?? operationClassFor(intent.tool, parseArgsPreview(intent.argsPreview));
  return operation !== 'read';
}

/** True for actions that must not replay blindly after an uncertain crash: sends, payments, financial writes, shells and unknown writes. */
export function isIrreversibleTool(name: string, args?: Record<string, unknown>): boolean {
  try {
    const risk = classifyTool(name, args);
    if (risk === 'send' || risk === 'execute') return true;
    // Ordinary document edits are reversible; only named irreversible writes (delete, pay, commit/push) hold for review.
    if (risk === 'write') return IRREVERSIBLE_NAME.test(name) || DESTRUCTIVE_NAME.test(name) || FINANCIAL_NAME.test(name) || /(?:^|[_-])(?:git_push|git_commit|git_merge|github_write)(?:$|[_-])/i.test(name);
    if (risk === 'edit') return false;
    return IRREVERSIBLE_NAME.test(name);
  } catch { return true; }
}

/** Whether a saved step intent needs review before another try. Old intents without the flag are checked by tool name and preview. */
export function intentIrreversible(intent: Pick<StepIntent, 'tool' | 'irreversible' | 'argsPreview'>): boolean {
  if (typeof intent.irreversible === 'boolean') return intent.irreversible;
  let args: Record<string, unknown> | undefined;
  if (intent.argsPreview) {
    try {
      const parsed = JSON.parse(intent.argsPreview);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) args = parsed as Record<string, unknown>;
    } catch { /* a cut preview is checked by tool name alone */ }
  }
  return isIrreversibleTool(intent.tool, args) || (args === undefined && IRREVERSIBLE_NAME.test(intent.tool));
}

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

/** Steps whose external action may have run before the app closed and still needs a person to check the outcome. */
export const pendingReconciliationSteps = (job: DurableJob): JobStep[] =>
  job.steps.filter((s) => s.status === 'pending_reconciliation');

export const hasPendingReconciliation = (job: DurableJob): boolean => pendingReconciliationSteps(job).length > 0;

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
    const steps = job.steps.map((step) => {
      if (step.status !== 'running') return step;
      // A mutating step with an intent but no receipt has an unknown outcome: stop it for review, never replay it.
      if (step.intent && intentNeedsReview(step.intent)) {
        return { ...step, status: 'pending_reconciliation' as StepStatus, pendingReason: RECONCILE_NOTE };
      }
      return { ...step, status: 'queued' as StepStatus };
    });
    if (steps.some((s, i) => s !== job.steps[i])) next = { ...next, steps };
    const needsReview = steps.some((s) => s.status === 'pending_reconciliation');
    if (['running', 'queued'].includes(job.status)) {
      recovered.push(job.id);
      next = {
        ...next, status: needsReview ? 'blocked' : 'paused', activity: undefined, recoveredAt: now, updatedAt: now,
        note: needsReview ? RECONCILE_NOTE : 'Paused when the app was closed. Resume to carry on from the last saved step.',
        activityLog: pushLog(next, needsReview ? 'Stopped after restart: action outcome needs review' : 'Recovered after restart'),
      };
    } else if (job.status === 'waiting_approval') {
      const requestId = job.approval?.requestId;
      recovered.push(job.id);
      if (requestId && approvals[requestId]?.state === 'waiting') {
        approvals[requestId] = { ...approvals[requestId], state: 'timed_out', answeredAt: now };
        expiredApprovals.push(requestId);
      }
      next = {
        ...next, status: needsReview ? 'blocked' : 'paused', activity: undefined, recoveredAt: now, updatedAt: now,
        approval: job.approval ? { ...job.approval, state: 'timed_out', answeredAt: now } : undefined,
        note: needsReview ? RECONCILE_NOTE : 'Paused when the app was closed while waiting for approval. Ask again, then resume.',
        activityLog: pushLog(next, needsReview ? 'Stopped after restart: action outcome needs review' : 'Approval request timed out after restart'),
      };
    } else if (needsReview && job.status !== 'blocked') {
      next = { ...next, status: 'blocked', activity: undefined, note: RECONCILE_NOTE, updatedAt: now };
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
  const pending = job.steps.filter((s) => s.status === 'pending_reconciliation').length;
  if (pending) parts.push(`${pending} ${pending === 1 ? 'action needs' : 'actions need'} review`);
  if (job.nextRetryAt) parts.push(`next try at ${new Date(job.nextRetryAt).toISOString()}`);
  return parts.join(' · ');
}

