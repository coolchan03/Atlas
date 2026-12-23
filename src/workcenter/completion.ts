/**
 * Proof-based completion contracts (audit H32). No task is called completed because a model said so: a completion
 * needs acceptance criteria, executed actions, a named output artifact, verification and evidence. Work that is
 * simulated, drafted, failed, blocked or still running is shown as partial, blocked or not verified.
 */
import type { DurableJob } from '../execution/types';

export type CompletionStatus = 'completed' | 'partial' | 'blocked' | 'unverified';
export type VerificationState = 'verified' | 'unverified' | 'failed';

export interface CompletionInput {
  state: 'done' | 'running' | 'queued' | 'waiting_approval' | 'paused' | 'blocked' | 'failed' | 'stopped';
  acceptanceCriteria?: string[];
  executedActions?: string[];
  artifact?: string;
  verification?: VerificationState;
  evidence?: string[];
  blockedReasons?: string[];
  /** True when the work was only planned, drafted or simulated, not executed for real. */
  simulated?: boolean;
}

export interface CompletionContract {
  status: CompletionStatus;
  statusLabel: string;
  summary: string;
  acceptanceCriteria: string[];
  executedActions: string[];
  artifact?: string;
  verification: VerificationState;
  evidence: string[];
  /** What is still missing for a verified completion, in plain words. */
  missing: string[];
}

const clean = (values?: string[]): string[] => (values ?? []).map((value) => value.trim()).filter(Boolean);

const STATUS_LABEL: Record<CompletionStatus, string> = {
  completed: 'Verified done',
  partial: 'Partial',
  blocked: 'Blocked',
  unverified: 'Not verified',
};

function contract(input: {
  status: CompletionStatus;
  summary: string;
  acceptanceCriteria: string[];
  executedActions: string[];
  artifact?: string;
  verification: VerificationState;
  evidence: string[];
  missing: string[];
}): CompletionContract {
  return { ...input, statusLabel: STATUS_LABEL[input.status] };
}

interface MissingInput {
  input: CompletionInput;
  criteria: string[];
  actions: string[];
  evidence: string[];
  artifact?: string;
}

function missingParts({ input, criteria, actions, evidence, artifact }: MissingInput): string[] {
  const verification = input.verification ?? 'unverified';
  const missing: string[] = [];
  if (!criteria.length) missing.push('No acceptance criteria were recorded.');
  if (!actions.length) missing.push('No executed action was recorded.');
  if (!artifact) missing.push('No output artifact was named.');
  if (verification !== 'verified') missing.push(verification === 'failed' ? 'The last check failed.' : 'No verification was recorded.');
  if (!evidence.length) missing.push('No evidence was recorded.');
  if (input.simulated) missing.push('The work was simulated or drafted, not executed for real.');
  return missing;
}

/** Decide the completion state from proof, never from a model claim. Pure. */
export function assessCompletion(input: CompletionInput): CompletionContract {
  const criteria = clean(input.acceptanceCriteria);
  const actions = clean(input.executedActions);
  const evidence = clean(input.evidence);
  const reasons = clean(input.blockedReasons);
  const verification = input.verification ?? 'unverified';
  const artifact = input.artifact?.trim() || undefined;
  const base = { acceptanceCriteria: criteria, executedActions: actions, artifact, verification, evidence };
  if (reasons.length || input.state === 'blocked') {
    const why = reasons[0] ?? 'the task is blocked.';
    return contract({ ...base, status: 'blocked', missing: reasons, summary: `Blocked: ${why}` });
  }
  if (input.state === 'failed') {
    return contract({ ...base, status: 'blocked', missing: ['The last attempt failed.'], summary: 'Blocked: the last attempt failed. Nothing is claimed as done.' });
  }
  const missing = missingParts({ input, criteria, actions, evidence, artifact });
  if (input.simulated) {
    return contract({ ...base, status: 'unverified', missing, summary: `Not verified: ${missing[0] ?? 'the work was simulated.'}` });
  }
  if (input.state !== 'done') {
    return contract({ ...base, status: 'partial', missing, summary: 'Partial: the work is not finished. Nothing is claimed as complete yet.' });
  }
  if (missing.length) {
    return contract({ ...base, status: 'unverified', missing, summary: `Not verified: ${missing[0] ?? 'proof is incomplete.'}` });
  }
  const parts = [artifact, verification, `${evidence.length} evidence item${evidence.length === 1 ? '' : 's'}`].filter(Boolean);
  return contract({ ...base, status: 'completed', missing: [], summary: `Verified done: ${parts.join(', ')}.` });
}

/** Completion contract for one durable job, from its receipts, artifact, evidence and verification flag. Pure. */
export function completionFromJob(job: DurableJob): CompletionContract {
  const executedActions = job.steps
    .filter((step) => step.receipt?.ok)
    .map((step) => `${step.tool ?? step.title}: ${step.receipt?.summary ?? 'done'}`);
  const metaVerified = job.meta?.verified === true || job.meta?.verified === 'true';
  const metaArtifact = typeof job.meta?.artifact === 'string' ? job.meta.artifact : undefined;
  const verification: VerificationState = metaVerified
    ? 'verified'
    : job.meta?.verification === 'failed'
      ? 'failed'
      : 'unverified';
  return assessCompletion({
    state: job.status,
    acceptanceCriteria: [`Finish: ${job.title}`],
    executedActions,
    artifact: job.artifact ?? metaArtifact,
    verification,
    evidence: job.evidence ?? [],
    blockedReasons: job.status === 'blocked' && job.note ? [job.note] : [],
  });
}
