/**
 * Connects chat turns and Goal Mode rounds to the durable ledger. Before a tool runs its intent is saved;
 * after it finishes a completion receipt is saved. When a recovered job is resumed, an action tool that
 * already has a committed receipt for the same tool and arguments is not run again.
 */
import type { ToolCall, ToolResult } from '../services/tools/types';
import { classifyTool, type ToolRiskClass } from '../services/tools/toolPolicy';
import { executionLedger, createDurableJob } from './index';
import {
  clipText, committedReceipt, hasPendingReconciliation, hashInput, isIrreversibleTool, isMutatingOperation, isSideEffectTool,
  operationClassFor, pendingReconciliationSteps, reauthBlockerFor, LedgerStorageError, LedgerUnavailableError,
} from './ledgerCore';
import { verifyToolOutcomeIn, type OutcomeContext } from './outcomeVerification';
import { askForToolApproval } from '../services/tools/toolApprovalRequests';
import { bindOutputStashJob } from '../services/tools/outputStash';
import { goalElapsedMs, type ChatGoal } from '../goals/goal';
import type { DurableJob, JobStatus, StepActionOutput, StepOnceResult, StepRunInput } from './types';

const activeJobs = new Map<string, string>();
let stepSequence = 0;

export function activeJobIdFor(chatId: string | undefined): string | undefined {
  return chatId ? activeJobs.get(chatId) : undefined;
}

export function clearActiveJobFor(chatId: string): void {
  activeJobs.delete(chatId);
}

/** Moves a chat's active ledger job to another job (for example when a chat turn starts working on a goal). */
export function activateChatJob(chatId: string, jobId: string): void {
  activeJobs.set(chatId, jobId);
}

/** Closes a ledger job that was replaced by another one, so it does not stay "running" forever. */
export async function retireChatJob(jobId: string, note: string): Promise<void> {
  try {
    const job = await executionLedger.getJob(jobId);
    if (!job || !['queued', 'running', 'paused', 'waiting_approval'].includes(job.status)) return;
    await executionLedger.updateJob(jobId, { status: 'done', activity: undefined, note });
  } catch { /* ledger bookkeeping only */ }
}

export interface BeginExecutionInput {
  chatId: string;
  jobId?: string;
  kind: 'chat' | 'goal';
  title: string;
  background?: string;
  agentId?: string;
  projectId?: string;
  budget?: import('./types').JobBudget;
}

/**
 * A new turn replaces the chat's earlier paused turns: the person carried on by writing again, so those
 * are not separate unfinished work. Turns waiting for approval or review are left alone.
 */
async function retireEarlierTurns(chatId: string): Promise<void> {
  const paused = await executionLedger.listJobs({ status: 'paused', kind: 'chat' });
  for (const job of paused) {
    if (job.owner?.chatId !== chatId || hasPendingReconciliation(job) || job.approval?.state === 'waiting') continue;
    await executionLedger.updateJob(job.id, { status: 'done', activity: undefined, note: 'Replaced by a later turn in this chat.' });
  }
}

/**
 * Starts or continues the ledger job for this chat turn. A recovered/paused job gets `resumedAt`, which
 * turns on side-effect dedupe. Returns the job id, or undefined when the ledger is unavailable.
 */
export async function beginChatExecution(input: BeginExecutionInput): Promise<string | undefined> {
  if (!input.chatId) return undefined;
  try {
    const id = input.jobId ?? `chat:${input.chatId}:${Date.now().toString(36)}:${stepSequence += 1}`;
    const existing = await executionLedger.getJob(id);
    if (!existing) {
      if (input.kind === 'chat' && !input.jobId) await retireEarlierTurns(input.chatId);
      await createDurableJob({
        id, kind: input.kind, title: input.title, budget: input.budget,
        owner: { chatId: input.chatId, ...(input.agentId ? { agentId: input.agentId } : {}), ...(input.projectId ? { projectId: input.projectId } : {}) },
        ...(input.background ? { background: input.background } : {}),
      });
      await executionLedger.updateJob(id, { status: 'running' });
    } else if (hasPendingReconciliation(existing)) {
      // Keep the job blocked for review. The active job id stays bound so no tool can bypass the ledger.
      activeJobs.set(input.chatId, id);
      return id;
    } else if (existing.status === 'paused' || existing.status === 'blocked') {
      const grantId = existing.approval?.state === 'approved' ? existing.approval.grantId : undefined;
      await executionLedger.resumeJob(id, grantId ? { grantId } : {});
    } else if (existing.status === 'queued') {
      await executionLedger.updateJob(id, { status: 'running' });
    }
    activeJobs.set(input.chatId, id);
    return id;
  } catch { return undefined; }
}

/** Ends the turn's job with truthful status. A job still waiting for approval is left waiting; a recovered request times it out later. */
export async function finishChatExecution(chatId: string, jobId: string | undefined, result: { status: 'done' | 'paused' | 'stopped' | 'failed' | 'blocked'; note?: string }): Promise<void> {
  const { status, note } = result;
  activeJobs.delete(chatId);
  if (!jobId) return;
  try {
    const job = await executionLedger.getJob(jobId);
    if (!job || job.status === 'waiting_approval') return;
    if (hasPendingReconciliation(job)) {
      await executionLedger.updateJob(jobId, { status: 'blocked', activity: undefined, note: job.note ?? 'Stopped for review: an external action may have completed before the app closed.' });
      return;
    }
    await executionLedger.updateJob(jobId, { status, activity: undefined, ...(note ? { note } : {}), ...(status === 'paused' ? { recoveredAt: undefined } : {}) });
  } catch { /* ledger failures must not break chat */ }
}

/** The cached result for a committed side effect in a resumed job. */
function reusedResult(toolCall: ToolCall, summary: string): ToolResult {
  return { ...(toolCall.id ? { toolCallId: toolCall.id } : {}), name: toolCall.name, status: 'ok', content: `[Not run again: this exact action already completed earlier in this job.]\n${summary}`, durationMs: 0 };
}

function argsPreview(args: Record<string, unknown> | undefined): string {
  try { return clipText(JSON.stringify(args ?? {}), 300); } catch { return '{}'; }
}

/** A truthful failed result for a call that was held back for review and never run. */
function reconciliationResult(toolCall: ToolCall, reason: string): ToolResult {
  return {
    ...(toolCall.id ? { toolCallId: toolCall.id } : {}), name: toolCall.name, status: 'error',
    error: reason, content: '', durationMs: 0,
  };
}

/** Turns a pending review into a truthful error result before more tools run. */
async function pendingReviewResult(toolCall: ToolCall, jobId: string, job: import('./types').DurableJob): Promise<ToolResult | null> {
  if (!hasPendingReconciliation(job)) return null;
  const first = pendingReconciliationSteps(job)[0];
  const reason = first.pendingReason ?? 'An external action may have completed before the app closed. Check it and record the outcome before running more tools. This action was not run.';
  await executionLedger.updateJob(jobId, { status: 'blocked', activity: undefined, note: reason }).catch(() => undefined);
  return reconciliationResult(toolCall, reason);
}

/** A thrown irreversible step is now pending reconciliation. Tell the model plainly and keep the job blocked. */
async function failedStepResult(toolCall: ToolCall, jobId: string): Promise<ToolResult | null> {
  const after = await executionLedger.getJob(jobId).catch(() => undefined);
  if (!after || !hasPendingReconciliation(after)) return null;
  const first = pendingReconciliationSteps(after)[0];
  return reconciliationResult(toolCall, first?.pendingReason ?? 'The action outcome is unknown. Check it before trying again. This action was not run.');
}

function riskClassFor(toolCall: ToolCall): ToolRiskClass {
  try { return classifyTool(toolCall.name, toolCall.arguments); } catch { return 'write'; }
}

interface ReauthPromptInput {
  toolCall: ToolCall;
  chatId: string | undefined;
  jobId: string;
  job: DurableJob;
  risk: ToolRiskClass;
  stepId: string;
  stepInput: StepRunInput;
}

/** Asks the person to approve an irreversible action again after a restart, and records that fresh approval. */
async function promptForReauthorization(input: ReauthPromptInput): Promise<ToolResult | null> {
  const { toolCall, chatId, jobId, job, risk, stepId, stepInput } = input;
  const reauth = reauthBlockerFor(job, stepInput);
  if (!reauth.required) return null;
  const decision = await askForToolApproval({
    tool: toolCall.name, risk, chatId, inputSummary: argsPreview(toolCall.arguments), allowAlways: risk !== 'send',
  }, toolCall.signal);
  if (decision === 'deny') return reconciliationResult(toolCall, `The person did not allow the "${toolCall.name}" tool again, so it was not run.`);
  try {
    await executionLedger.authorizeStepReplay(jobId, reauth.stepId ?? stepId, { confirmedByUser: true, note: `Approved again in the tool prompt (${decision}).` });
  } catch (error) {
    return reconciliationResult(toolCall, error instanceof Error ? error.message : String(error));
  }
  if (decision === 'once') toolCall.approvalGrant = 'once';
  return null;
}

/** Runs one tool and turns its result into the ledger's action output with a post-state check. */
async function runToolWithVerification(toolCall: ToolCall, run: () => Promise<ToolResult>, context?: OutcomeContext): Promise<StepActionOutput<ToolResult>> {
  const result = await run();
  const ref = /kept as "(out-\d+)"/.exec(result.content)?.[1];
  const check = verifyToolOutcomeIn({ tool: toolCall.name, args: toolCall.arguments, result, ...(context ? { context } : {}) });
  const supplied = check.source === 'read-only' ? undefined : {
    verified: check.verified, checked: check.checked, ...(check.status !== 'not-applicable' ? { status: check.status } : {}),
    ...(check.reportedSuccess ? { reportedSuccess: true } : {}), observedEffect: check.observedEffect,
    ...(check.detail ? { detail: check.detail } : {}), rollback: check.rollback,
  };
  return {
    value: result, ok: result.status === 'ok',
    summary: clipText(result.content || result.error || result.status || 'Done', 1500),
    output: clipText(result.content ?? '', 2000), ...(ref ? { outputRef: ref } : {}),
    ...(supplied ? { verification: supplied } : {}),
  };
}

/** A truthful fallback result when the action returned no value. */
function completedResult(toolCall: ToolCall, summary: string | undefined): ToolResult {
  return { ...(toolCall.id ? { toolCallId: toolCall.id } : {}), name: toolCall.name, content: summary ?? 'Done', status: 'ok', durationMs: 0 };
}

/** Stable dedupe key for a tool call. Safe repeats include the call id; exact replayed calls stay blocked. */
function dedupeKeyFor(toolCall: ToolCall, argsHash: string, stepId: string): string {
  const repeatable = /^screen_/.test(toolCall.name) || toolCall.name === 'run_shell' || toolCall.name === 'open_in_vscode';
  return `${toolCall.name}:${argsHash}${repeatable ? `:${toolCall.id ?? stepId}` : ''}`;
}

/** Returns the cached result for a committed side effect in a resumed job, or null when the action should run. */
function reusedCommittedResult(input: { toolCall: ToolCall; job: DurableJob; sideEffect: boolean; resumed: boolean; dedupeKey: string }): ToolResult | null {
  if (!input.sideEffect || !input.resumed) return null;
  const done = committedReceipt(input.job, input.dedupeKey);
  return done ? reusedResult(input.toolCall, done.summary) : null;
}

/** Turns a ledger step outcome into the model-facing tool result. */
function resultFromOutcome(toolCall: ToolCall, outcome: StepOnceResult<ToolResult>): ToolResult {
  if (outcome.blocked) return reconciliationResult(toolCall, outcome.reason ?? 'This action waits for review. It was not run.');
  if (outcome.verificationFailed) return reconciliationResult(toolCall, outcome.reason ?? 'The action did not show that it took effect, so it is not confirmed as done.');
  if (outcome.reused) return reusedResult(toolCall, outcome.receipt?.summary ?? '');
  return (outcome.value as ToolResult | undefined) ?? completedResult(toolCall, outcome.receipt?.summary);
}

/**
 * Wraps one tool call with ledger intent/receipt recording. A resumed job skips a side-effecting tool
 * whose exact call already has a committed receipt. Without a durable job, only pure reads may run; any
 * mutating/unknown tool fails closed and is never called.
 */
export async function runRecordedToolCall(toolCall: ToolCall, chatId: string | undefined, run: () => Promise<ToolResult>): Promise<ToolResult> {
  const operation = operationClassFor(toolCall.name, toolCall.arguments);
  const mutating = isMutatingOperation(operation);
  const noLedgerResult = (): ToolResult => reconciliationResult(
    toolCall,
    `The durable execution ledger is not available for this ${operation} action, so it was not run. Check storage and try again.`,
  );
  const jobId = activeJobIdFor(chatId);
  if (!jobId) return mutating ? noLedgerResult() : run();
  let job: import('./types').DurableJob | undefined;
  try { job = await executionLedger.getJob(jobId); } catch { return mutating ? noLedgerResult() : run(); }
  if (!job) return mutating ? noLedgerResult() : run();
  stepSequence += 1;
  const argsHash = hashInput(toolCall.arguments ?? {});
  const stepId = `tool-${stepSequence}-${argsHash.slice(0, 6)}`;
  const sideEffect = isSideEffectTool(toolCall.name, toolCall.arguments);
  const resumed = job.resumedAt !== undefined || job.recoveredAt !== undefined;
  const dedupeKey = dedupeKeyFor(toolCall, argsHash, stepId);
  const pending = await pendingReviewResult(toolCall, jobId, job);
  if (pending) return pending;
  const committed = reusedCommittedResult({ toolCall, job, sideEffect, resumed, dedupeKey });
  if (committed) return committed;
  const risk = riskClassFor(toolCall);
  const stepInput: StepRunInput = {
    // The step key is unique per call; a side effect also stores the canonical tool+args key on its receipt for resumed dedupe.
    id: stepId, title: `${toolCall.name} (${risk})`, tool: toolCall.name, idempotencyKey: `${jobId}:${stepId}`,
    ...(sideEffect ? { receiptKey: dedupeKey } : {}), argsHash, argsPreview: argsPreview(toolCall.arguments),
    irreversible: isIrreversibleTool(toolCall.name, toolCall.arguments),
    precondition: {
      summary: `Job ${job.status} with ${job.steps.length} recorded steps before ${toolCall.name} ran.`,
      checkedAt: Date.now(), argsHash,
    },
  };
  // An irreversible step that a person marked not completed after a restart needs a fresh, explicit approval first.
  const reauthResult = await promptForReauthorization({ toolCall, chatId, jobId, job, risk, stepId, stepInput });
  if (reauthResult) return reauthResult;
  bindOutputStashJob(jobId);
  try {
    // Never fall back to calling run() again here: if the action already ran, a second call would repeat the side effect.
    const outcome = await executionLedger.runStepOnce(jobId, stepInput, (context) => runToolWithVerification(toolCall, run, context));
    return resultFromOutcome(toolCall, outcome);
  } catch (error) {
    const reviewed = await failedStepResult(toolCall, jobId);
    if (reviewed) return reviewed;
    const message = error instanceof Error ? error.message : String(error);
    if (error instanceof LedgerStorageError || error instanceof LedgerUnavailableError) {
      return reconciliationResult(toolCall, `This ${operation} action was not run because the durable execution ledger failed: ${message}`);
    }
    if (mutating) return reconciliationResult(toolCall, `The ${toolCall.name} action failed and its outcome was not confirmed: ${message}`);
    throw error;
  } finally {
    bindOutputStashJob(undefined);
  }
}

/** Stable ledger job id for one goal (a new goal gets a new id because createdAt changes). */
export const goalJobId = (chatId: string, createdAt: number): string => `goal:${chatId}:${createdAt}`;

/** Starts or resumes the ledger job for an active goal. */
export async function ensureGoalExecution(chatId: string, goal: ChatGoal, background?: string): Promise<string | undefined> {
  const budget = goal.budget;
  return beginChatExecution({
    chatId, jobId: goalJobId(chatId, goal.createdAt), kind: 'goal', title: `Goal: ${goal.text}`,
    ...(background ? { background } : {}),
    ...(budget ? { budget: { maxSteps: budget.maxRounds, maxDurationMs: budget.maxDurationMs, ...(budget.maxToolCalls !== undefined ? { maxToolCalls: budget.maxToolCalls } : {}) } } : {}),
  });
}

function goalJobStatus(goal: ChatGoal): JobStatus {
  if (goal.status === 'active') return goal.nextRoundAt ? 'paused' : 'running';
  if (goal.status === 'paused') return 'paused';
  if (goal.status === 'done') return 'done';
  return 'blocked';
}

/** Copies goal progress, budget and evidence into its ledger job. Never throws. */
export async function updateGoalExecution(chatId: string, goal: ChatGoal, jobId?: string): Promise<void> {
  try {
    const id = jobId ?? goalJobId(chatId, goal.createdAt);
    const existing = await executionLedger.getJob(id);
    if (!existing) await ensureGoalExecution(chatId, goal);
    const budget = goal.budget;
    const status = goalJobStatus(goal);
    const patch: Partial<import('./types').DurableJob> = {
      title: `Goal: ${goal.text}`, status,
      usage: { steps: goal.rounds, toolCalls: goal.toolCalls ?? 0, tokens: existing?.usage.tokens ?? 0 },
      checkpoint: { rounds: goal.rounds, toolCalls: goal.toolCalls ?? 0, elapsedMs: goalElapsedMs(goal), goalStatus: goal.status },
      activity: status === 'running' ? `Goal round ${goal.rounds + 1}` : undefined,
      note: goal.note || undefined,
      result: goal.status === 'done' ? goal.note : undefined,
      evidence: goal.status === 'done' ? [...(goal.evidence ?? []), goal.note].filter(Boolean) : existing?.evidence,
      ...(budget ? { budget: { maxSteps: budget.maxRounds, maxDurationMs: budget.maxDurationMs, ...(budget.maxToolCalls !== undefined ? { maxToolCalls: budget.maxToolCalls } : {}) } } : {}),
    };
    await executionLedger.updateJob(id, patch);
  } catch { /* ledger failures must not change goal behaviour */ }
}

/** Saves a goal round checkpoint (round number and the answer that led to another round) before continuing. */
export async function checkpointGoalRound(chatId: string, goal: ChatGoal, answer: string): Promise<void> {
  try {
    const id = goalJobId(chatId, goal.createdAt);
    if (!(await executionLedger.getJob(id))) return;
    await executionLedger.saveCheckpoint(id, { round: goal.rounds, answer: clipText(answer, 600), savedAt: Date.now() });
  } catch { /* checkpoint is best-effort */ }
}

/** A short boot line for the job bar: last activity and whether it can continue in background. */
export function chatJobSummary(jobId: string): string {
  const job = executionLedger.peekJob(jobId);
  if (!job) return '';
  return `${job.title}: ${job.status.replace('_', ' ')}${job.activity ? ` · ${job.activity}` : ''}`;
}
