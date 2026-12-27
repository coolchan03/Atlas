/**
 * Durable execution ledger types. Every autonomous flow (chat turns, Goal Mode, long runs, teams, roles,
 * coding jobs and scheduled work) records one job here, so a restarted app can tell committed work from
 * unfinished work and can never repeat a side effect that already has a receipt.
 */
export type JobStatus = 'queued' | 'running' | 'waiting_approval' | 'paused' | 'done' | 'failed' | 'stopped' | 'blocked';
export type JobKind = 'chat' | 'goal' | 'longrun' | 'team' | 'role' | 'coding' | 'schedule';
export type StepStatus = 'queued' | 'running' | 'pending_reconciliation' | 'done' | 'failed' | 'skipped';
export type ApprovalStatus = 'waiting' | 'approved' | 'denied' | 'timed_out';
/** How much of an action's outcome was checked: verified, merely reported by the tool, unverified, unknown, failed, or not applicable. */
export type ReceiptVerification = 'verified' | 'reported-success' | 'unverified' | 'unknown' | 'failed' | 'not-applicable';
/** Explicit operation class used to decide whether a step must fail closed without a durable ledger. */
export type OperationClass = 'read' | 'write' | 'send' | 'execute' | 'destructive' | 'financial';

/** Who allowed a mutating step and at what risk. */
export interface StepPermission {
  /** Risk class of the tool call: read, write, send, execute and so on. */
  risk: string;
  needsApproval: boolean;
  /** Where permission came from when known: an explicit approval record/grant, the tool policy, or not yet known. */
  source: 'approval' | 'policy' | 'unknown';
  approvalRequestId?: string;
  grantId?: string;
}

/** What was true before a step ran, captured so a restart can tell where it stopped. */
export interface StepPrecondition {
  summary: string;
  checkedAt: number;
  argsHash?: string;
}

/** Optional post-state check returned by a step. `checked: false` means no real check was possible (recorded as unverified). */
export interface StepVerification {
  verified: boolean;
  checked?: boolean;
  /** Claim vs proof: reported-success and unverified never count as verified; unknown means the check could not run. */
  status?: 'verified' | 'reported-success' | 'unverified' | 'unknown' | 'failed';
  reportedSuccess?: boolean;
  observedEffect?: string;
  detail?: string;
  rollback?: string;
}

/** One explicit approval that lets an irreversible step run again after a person reviewed a restart. */
export interface StepReauthorization {
  authorizedAt: number;
  confirmation: 'approval' | 'grant' | 'user';
  approvalRequestId?: string;
  grantId?: string;
  note?: string;
}

/** What a step action returns. Existing callers may omit the optional verification, summary and flags. */
export interface StepActionOutput<T> {
  value: T;
  summary?: string;
  output?: string;
  outputRef?: string;
  ok?: boolean;
  verification?: StepVerification;
}

/** Proof that one step finished. Kept even if the process dies right after the side effect ran. */
export interface CompletionReceipt {
  stepId: string;
  idempotencyKey: string;
  /** Operation token sent to APIs that support idempotency keys. Stored so a retry after review reuses the same token. */
  idempotencyToken?: string;
  committedAt: number;
  digest: string;
  summary: string;
  ok: boolean;
  /** True when a person or a verifier confirmed the outcome after an uncertain crash. */
  reconciled?: boolean;
  /** Whether a postcondition was checked, could not be checked, or failed. */
  verification?: ReceiptVerification;
  /** What was observed after the action (the tool's reported result or a verifier's finding). */
  observedEffect?: string;
  /** Rollback or recovery option to use before repeating or undoing this action. */
  rollback?: string;
  /** The actor that ran the step (agent, chat, project or user). */
  actor?: string;
}

/** Saved before a tool runs: what will run and with what exact input digest. */
export interface StepIntent {
  tool: string;
  argsHash: string;
  idempotencyKey: string;
  /** Canonical key stored on the receipt (for example tool + argument hash) so recovery finds the same action. */
  receiptKey?: string;
  /** Operation-level token for supported APIs, saved before the action starts. */
  idempotencyToken?: string;
  /** True for sends, payments, financial writes, shell commands and other actions that must not replay blindly. */
  irreversible?: boolean;
  /** Explicit operation class saved before the action so recovery knows whether an interrupted step needs review. */
  operationClass?: OperationClass;
  argsPreview?: string;
  recordedAt: number;
  /** Exact actor that initiated the action: agent, chat, project or user. */
  actor?: string;
  /** Risk and approval context captured for this action. */
  permission?: StepPermission;
  /** What was expected before the action ran. */
  precondition?: StepPrecondition;
}

export interface JobStep {
  id: string;
  title: string;
  status: StepStatus;
  tool?: string;
  intent?: StepIntent;
  receipt?: CompletionReceipt;
  /** Bounded intermediate output, enough to tell what happened without storing giant results. */
  output?: string;
  /** Id of a large tool result kept in durable output storage. */
  outputRef?: string;
  checkpointVersion?: number;
  error?: string;
  attempts: number;
  startedAt?: number;
  finishedAt?: number;
  /** Why this step waits for review: the app closed after an external action started, before its receipt was saved. */
  pendingReason?: string;
  reconciledAt?: number;
  reconciledOutcome?: 'committed' | 'not_committed';
  /** True when an irreversible step marked not completed needs a fresh approval before it can run again. */
  reauthRequired?: boolean;
  reauthReason?: string;
}

export interface JobBudget {
  maxSteps?: number;
  maxToolCalls?: number;
  maxDurationMs?: number;
  maxTokens?: number;
}

export interface JobUsage {
  steps: number;
  toolCalls: number;
  tokens: number;
}

export interface JobApproval {
  requestId: string;
  state: ApprovalStatus;
  tool: string;
  scope: string;
  requestedAt: number;
  answeredAt?: number;
  grantId?: string;
  idempotencyKey?: string;
}

export interface ScopedGrant {
  id: string;
  jobId: string;
  tool: string;
  scope: string;
  issuedAt: number;
  expiresAt?: number;
  usedAt?: number;
}

export interface ApprovalRecord extends JobApproval {
  jobId?: string;
  chatId?: string;
  inputSummary?: string;
    timeoutMs?: number;
}

export interface DurableJob {
  id: string;
  kind: JobKind;
  title: string;
  status: JobStatus;
  createdAt: number;
  updatedAt: number;
  owner?: { agentId?: string; chatId?: string; projectId?: string };
  steps: JobStep[];
  budget?: JobBudget;
  usage: JobUsage;
  checkpointVersion: number;
  /** Last saved checkpoint data (bounded), used to resume without redoing committed work. */
  checkpoint?: Record<string, string | number | boolean | undefined>;
  activity?: string;
  activityLog?: string[];
  note?: string;
  error?: string;
  result?: string;
  evidence?: string[];
  artifact?: string;
  approval?: JobApproval;
  attempts: number;
  nextRetryAt?: number;
  /** Set when a recovered job is taken up again; side-effect dedupe applies after this. */
  resumedAt?: number;
  recoveredAt?: number;
  /** Plain text about whether this task can continue in the background on this device. */
  background?: string;
  meta?: Record<string, string | number | boolean | undefined>;
  /** Fresh approvals given after a person reviewed a restart, keyed by the canonical action key. */
  reauthorizations?: Record<string, StepReauthorization>;
}

export interface LedgerState {
  version: 1;
  jobs: DurableJob[];
  approvals: Record<string, ApprovalRecord>;
  grants: Record<string, ScopedGrant>;
}

export interface LedgerStorage {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem?: (key: string) => Promise<void>;
}

export interface StepOnceResult<T> {
  reused: boolean;
  value?: T;
  receipt?: CompletionReceipt;
  /** True when the step did not run because an earlier external action needs reconciliation first or a fresh approval. */
  blocked?: boolean;
  reason?: string;
  /** True when the step is held until a person explicitly re-authorizes this irreversible action. */
  needsReauthorization?: boolean;
  /** True when the action ran but its postcondition was not observed, so it is not confirmed as done. */
  verificationFailed?: boolean;
  /** What the outcome check established: verified, reported-success, unverified, unknown, failed or not-applicable. */
  outcomeStatus?: ReceiptVerification;
}

export interface StepActionContext {
  jobId: string;
  stepId: string;
  idempotencyKey: string;
  idempotencyToken: string;
}

export interface ReconciliationItem {
  jobId: string;
  stepId: string;
  title: string;
  tool: string;
  idempotencyToken?: string;
  reason?: string;
  recordedAt?: number;
  actor?: string;
  risk?: string;
  observedEffect?: string;
  rollback?: string;
  reauthRequired?: boolean;
}

export interface StepRunInput {
  id: string;
  title: string;
  tool?: string;
  /** Key stored on the intent and used for the at-most-once check of this step call. */
  idempotencyKey?: string;
  /** Optional canonical key stored on the completion receipt (for example tool + argument hash) so a later resumed run can match it. */
  receiptKey?: string;
  argsHash?: string;
  argsPreview?: string;
  /** Explicit operation idempotency token; a stable token is generated and saved when omitted. */
  idempotencyToken?: string;
  /** True when this step must not run again after an uncertain crash until a person checks the outcome. */
  irreversible?: boolean;
  /** Explicit operation class; derived from the tool and arguments when omitted. */
  operationClass?: OperationClass;
  /** Pure reads may run without a ledger when this is not false. Mutating classes always require the ledger. */
  allowUnledgeredRead?: boolean;
  /** Exact actor that ran the step; derived from the job owner when omitted. */
  actor?: string;
  /** Risk and approval context; derived from the tool and job when omitted. */
  permission?: StepPermission;
  /** What was expected before the step ran; a job snapshot is recorded when omitted. */
  precondition?: StepPrecondition;
}
