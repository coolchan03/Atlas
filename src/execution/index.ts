/**
 * The one shared execution ledger for autonomous work. Screens can subscribe through `useExecutionLedger`;
 * services call the async functions below. Everything is persisted, so a force-closed app keeps its jobs,
 * committed receipts and approval states.
 */
import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ExecutionLedger } from './ledgerCore';
import type {
  ApprovalRecord, ApprovalStatus, DurableJob, JobBudget, JobKind, JobStatus, LedgerState,
  LedgerStorage, ReconciliationItem, StepActionContext, StepActionOutput, StepOnceResult, StepRunInput,
} from './types';

export * from './types';
export {
  actorForOwner, canonicalKeyFor, clipText, describeJobProgress, hasPendingReconciliation, LEDGER_STORAGE_KEY, MAX_JOB_STEPS, REAUTH_NOTE,
  budgetExceeded, committedReceipt, hashInput, intentIrreversible, intentNeedsReview, isIrreversibleOperation, isIrreversibleTool, isMutatingOperation,
  isSideEffectTool, operationClassFor, pendingReconciliationSteps, reauthBlockerFor, cloneLedgerState, storageErrorMessage,
  LedgerStorageError, LedgerUnavailableError, StepOutcomeUncertainError,
} from './ledgerCore';
export { verifyToolOutcome, verifyToolOutcomeIn, classifyToolFailure, registerToolOutcomeVerifier, rollbackHintFor } from './outcomeVerification';
export type { ToolFailureClass, OutcomeStatus, OutcomeCheck, OutcomeCheckSource, ToolOutcomeResult } from './outcomeVerification';

interface LedgerView {
  jobs: DurableJob[];
  approvals: Record<string, ApprovalRecord>;
  ready: boolean;
}
export const useExecutionLedger = create<LedgerView>(() => ({ jobs: [], approvals: {}, ready: false }));

const asyncStorage: LedgerStorage = {
  getItem: (key) => AsyncStorage.getItem(key),
  setItem: (key, value) => AsyncStorage.setItem(key, value),
  removeItem: (key) => AsyncStorage.removeItem(key),
};

export const executionLedger = new ExecutionLedger(asyncStorage);

function refresh(): void {
  useExecutionLedger.setState({ jobs: executionLedger.peekJobs().map((j) => ({ ...j })), approvals: { ...executionLedger.peekApprovals() }, ready: true });
}

async function withRefresh<T>(promise: Promise<T>): Promise<T> {
  try { return await promise; } finally { refresh(); }
}

/** For tests and other storage backends: a ledger over the given storage. */
export function createExecutionLedger(storage: LedgerStorage, options?: { key?: string; now?: () => number }): ExecutionLedger {
  return new ExecutionLedger(storage, options);
}

export async function ensureExecutionLedger(): Promise<void> { await withRefresh(executionLedger.ensureReady()); }

export function createDurableJob(input: Parameters<ExecutionLedger['createJob']>[0]): Promise<DurableJob> {
  return withRefresh(executionLedger.createJob(input));
}

export function getDurableJob(id: string): Promise<DurableJob | undefined> { return withRefresh(executionLedger.getJob(id)); }
export function listDurableJobs(filter?: { status?: JobStatus; kind?: JobKind; limit?: number }): Promise<DurableJob[]> {
  return withRefresh(executionLedger.listJobs(filter));
}
export function updateDurableJob(id: string, patch: Partial<DurableJob>): Promise<DurableJob | undefined> { return withRefresh(executionLedger.updateJob(id, patch)); }
export function setDurableJobStatus(id: string, status: JobStatus, note?: string): Promise<DurableJob | undefined> { return withRefresh(executionLedger.setStatus(id, status, note)); }
export function setJobActivity(id: string, label: string): Promise<void> { return withRefresh(executionLedger.setActivity(id, label)); }
export function setDurableJobBudget(id: string, budget: JobBudget): Promise<DurableJob | undefined> { return withRefresh(executionLedger.setBudget(id, budget)); }
export function addJobUsage(id: string, delta: Partial<{ steps: number; toolCalls: number; tokens: number }>): Promise<DurableJob | undefined> { return withRefresh(executionLedger.addUsage(id, delta)); }
export function pauseDurableJob(id: string): Promise<DurableJob | undefined> { return withRefresh(executionLedger.pauseJob(id)); }
export function stopDurableJob(id: string): Promise<DurableJob | undefined> { return withRefresh(executionLedger.stopJob(id)); }
export function resumeDurableJob(id: string, options?: { grantId?: string }): Promise<DurableJob> { return withRefresh(executionLedger.resumeJob(id, options)); }
export function retryDurableJob(id: string): Promise<DurableJob | undefined> { return withRefresh(executionLedger.retryJob(id)); }
export function saveJobCheckpoint(id: string, checkpoint: Record<string, string | number | boolean | undefined>, stepId?: string): Promise<void> {
  return withRefresh(executionLedger.saveCheckpoint(id, checkpoint, stepId));
}
export function recordStepIntent(jobId: string, step: StepRunInput): Promise<void> { return withRefresh(executionLedger.recordStepIntent(jobId, step)); }
export function runJobStepOnce<T>(jobId: string, step: StepRunInput, action: (context: StepActionContext) => Promise<StepActionOutput<T>>): Promise<StepOnceResult<T>> {
  return withRefresh(executionLedger.runStepOnce(jobId, step, action));
}
export function listPendingReconciliations(jobId?: string): Promise<ReconciliationItem[]> {
  return withRefresh(executionLedger.listPendingReconciliations(jobId));
}
export function reconcileJobStep(jobId: string, stepId: string, input: { committed: boolean; summary?: string }): Promise<DurableJob | undefined> {
  return withRefresh(executionLedger.reconcileStep(jobId, stepId, input));
}
/** Records a fresh approval so a reconciled irreversible step can run again after a restart. */
export function authorizeJobStepReplay(jobId: string, stepId: string, input?: { grantId?: string; approvalRequestId?: string; confirmedByUser?: boolean; note?: string }): Promise<DurableJob | undefined> {
  return withRefresh(executionLedger.authorizeStepReplay(jobId, stepId, input));
}
export function requestJobApproval(input: Parameters<ExecutionLedger['requestApproval']>[0]): Promise<void> {
  return withRefresh(executionLedger.requestApproval(input));
}
export function answerJobApproval(requestId: string, status: Exclude<ApprovalStatus, 'waiting'>, now?: number): Promise<ApprovalRecord | undefined> {
  return withRefresh(executionLedger.answerApproval(requestId, status, now));
}
/** Records the answer to an interactive tool approval prompt in the ledger. */
export function resolveApproval(requestId: string, decision: 'once' | 'chat' | 'run' | 'always' | 'deny' | 'timed_out'): Promise<ApprovalRecord | undefined> {
  return withRefresh(executionLedger.resolveApproval(requestId, decision));
}
export function expireJobApprovals(maxAgeMs?: number, now?: number): Promise<string[]> {
  return withRefresh(executionLedger.expireApprovals(maxAgeMs, now));
}
/** Continues a job right after its interactive approval prompt was answered. Uses the scoped grant issued for that prompt. */
export async function resumeDurableJobAfterApproval(requestId: string): Promise<DurableJob | undefined> {
  await executionLedger.ensureReady();
  const record = executionLedger.peekApprovals()[requestId];
  if (!record?.jobId || record.state !== 'approved' || !record.grantId) { refresh(); return undefined; }
  const job = executionLedger.peekJob(record.jobId);
  if (!job || job.status !== 'paused') { refresh(); return job; }
  return withRefresh(executionLedger.resumeJob(record.jobId, { grantId: record.grantId }));
}
export async function recoverExecutionLedger(): Promise<string[]> {
  const recovered = await executionLedger.recoverAfterRestart();
  refresh();
  return recovered;
}
export function getExecutedJobState(): LedgerState { return { version: 1, jobs: executionLedger.peekJobs(), approvals: executionLedger.peekApprovals(), grants: {} }; }
