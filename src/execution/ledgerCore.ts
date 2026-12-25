/**
 * Durable execution ledger: the persisted ExecutionLedger class. Pure rules live in ledgerRules.ts and are
 * re-exported here so existing imports keep working.
 */
import type {
  ApprovalRecord, ApprovalStatus, CompletionReceipt, DurableJob, JobApproval, JobBudget, JobKind, JobStatus, LedgerState,
  LedgerStorage, ReconciliationItem, ScopedGrant, StepActionContext, StepActionOutput, StepOnceResult, StepRunInput,
} from './types';
import {
  LEDGER_STORAGE_KEY, MAX_APPROVAL_AGE_MS, MAX_JOB_TEXT, MAX_LEDGER_JOBS, REAUTH_NOTE, RECONCILE_NOTE, actionToken, buildStepIntent, canonicalKeyFor,
  applyReconciliation, applyStepReauthorization, clipText, committedReceipt, emptyLedgerState, enrichPermission, hasPendingReconciliation, hashInput, intentIrreversible,
  isIrreversibleTool, issueGrant, makeJob, nextStatusForControl, isSideEffectTool, parseArgsPreview, pendingReconciliationItems, pushLog, reauthBlockerFor,
  recoverInterrupted, setStep, touch, trimJobs, upsertStep,
} from './ledgerRules';
import { completeStepExecution, pendingStepResult, recordStepFailure, type StepReceiptInput } from './stepOutcome';

export * from './ledgerRules';

let grantSequence = 0;

/** Persisted ledger with serialized writes and restart recovery. */
export class ExecutionLedger {
  private state: LedgerState = emptyLedgerState();
  private ready: Promise<void> | null = null;
  private loaded = false;
  private chain: Promise<unknown> = Promise.resolve();
  private readonly storage: LedgerStorage;
  private readonly key: string;
  private readonly now: () => number;

  constructor(storage: LedgerStorage, options: { key?: string; now?: () => number } = {}) {
    this.storage = storage;
    this.key = options.key ?? LEDGER_STORAGE_KEY;
    this.now = options.now ?? Date.now;
  }

  ensureReady(): Promise<void> {
    if (!this.ready) this.ready = this.load();
    return this.ready;
  }

  private async load(): Promise<void> {
    try {
      const raw = await this.storage.getItem(this.key);
      const parsed = raw ? JSON.parse(raw) as LedgerState : undefined;
      if (parsed && parsed.version === 1 && Array.isArray(parsed.jobs)) {
        this.state = { version: 1, jobs: parsed.jobs, approvals: parsed.approvals ?? {}, grants: parsed.grants ?? {} };
      }
    } catch { this.state = emptyLedgerState(); }
    this.loaded = true;
    const { state, recovered } = recoverInterrupted(this.state, this.now());
    this.state = state;
    if (recovered.length) await this.persist();
  }

  private enqueue<T>(fn: () => T | Promise<T>): Promise<T> {
    const run = this.chain.then(fn, fn);
    this.chain = run.then(() => undefined, () => undefined);
    return run;
  }

  private async persist(): Promise<void> {
    try { await this.storage.setItem(this.key, JSON.stringify(this.state)); } catch { /* a failed save must not crash the job; the next change tries again */ }
  }

  /** Test/dev hook: forget the in-memory copy and read the storage again (simulates a fresh app process). */
  reload(): Promise<void> { this.ready = null; this.loaded = false; this.state = emptyLedgerState(); return this.ensureReady(); }
  isLoaded(): boolean { return this.loaded; }
  peekJobs(): DurableJob[] { return this.state.jobs; }
  peekApprovals(): Record<string, ApprovalRecord> { return this.state.approvals; }
  peekJob(id: string): DurableJob | undefined { return this.state.jobs.find((j) => j.id === id); }

  private mutate(fn: (state: LedgerState, now: number) => void): Promise<void> {
    return this.enqueue(async () => {
      await this.ensureReady();
      fn(this.state, this.now());
      this.state = { ...this.state, jobs: trimJobs(this.state.jobs) };
      await this.persist();
    });
  }

  getJob(id: string): Promise<DurableJob | undefined> {
    return this.enqueue(async () => { await this.ensureReady(); return this.peekJob(id); });
  }

  listJobs(filter: { status?: JobStatus; kind?: JobKind; limit?: number } = {}): Promise<DurableJob[]> {
    return this.enqueue(async () => {
      await this.ensureReady();
      return this.state.jobs
        .filter((j) => (!filter.status || j.status === filter.status) && (!filter.kind || j.kind === filter.kind))
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, filter.limit ?? MAX_LEDGER_JOBS);
    });
  }

  createJob(input: Parameters<typeof makeJob>[0]): Promise<DurableJob> {
    return this.enqueue(async () => {
      await this.ensureReady();
      const existing = this.peekJob(input.id);
      if (existing) return existing;
      const job = makeJob(input, this.now());
      this.state.jobs = [...this.state.jobs, job];
      await this.persist();
      return job;
    });
  }

  /** Applies a patch to one job. Returns the updated job or undefined when it is gone. */
  updateJob(id: string, patch: Partial<DurableJob>): Promise<DurableJob | undefined> {
    return this.enqueue(async () => {
      await this.ensureReady();
      let updated: DurableJob | undefined;
      this.state.jobs = this.state.jobs.map((job) => {
        if (job.id !== id) return job;
        updated = touch({ ...job, ...patch }, this.now());
        return updated;
      });
      if (updated) await this.persist();
      return updated;
    });
  }

  /** Status change with a plain note; ignores unknown jobs. */
  setStatus(id: string, status: JobStatus, note?: string): Promise<DurableJob | undefined> {
    const patch: Partial<DurableJob> = { status, activity: undefined, ...(note !== undefined ? { note } : {}) };
    if (status === 'done') { patch.nextRetryAt = undefined; }
    return this.updateJob(id, patch);
  }

  setActivity(id: string, label: string): Promise<void> {
    return this.mutate((state, now) => {
      const job = state.jobs.find((j) => j.id === id);
      if (!job) return;
      job.activity = clipText(label, 160);
      job.activityLog = pushLog(job, label);
      job.updatedAt = now;
    });
  }

  setBudget(id: string, budget: JobBudget): Promise<DurableJob | undefined> { return this.updateJob(id, { budget }); }

  addUsage(id: string, delta: Partial<{ steps: number; toolCalls: number; tokens: number }>): Promise<DurableJob | undefined> {
    return this.enqueue(async () => {
      await this.ensureReady();
      let updated: DurableJob | undefined;
      this.state.jobs = this.state.jobs.map((job) => {
        if (job.id !== id) return job;
        const usage = { steps: job.usage.steps + (delta.steps ?? 0), toolCalls: job.usage.toolCalls + (delta.toolCalls ?? 0), tokens: job.usage.tokens + (delta.tokens ?? 0) };
        updated = touch({ ...job, usage }, this.now());
        return updated;
      });
      if (updated) await this.persist();
      return updated;
    });
  }

  pauseJob(id: string): Promise<DurableJob | undefined> {
    return this.enqueue(async () => {
      await this.ensureReady();
      const job = this.peekJob(id);
      const next = job ? nextStatusForControl(job.status, 'pause') : null;
      if (!job || !next) return job;
      const updated = touch({ ...job, status: next, activity: undefined, note: 'Paused.' }, this.now());
      this.state.jobs = this.state.jobs.map((j) => j.id === id ? updated : j);
      await this.persist();
      return updated;
    });
  }

  stopJob(id: string): Promise<DurableJob | undefined> {
    return this.enqueue(async () => {
      await this.ensureReady();
      const job = this.peekJob(id);
      if (!job) return undefined;
      const next = nextStatusForControl(job.status, 'stop');
      if (!next) {
        if (job.status === 'paused') {
          const stopped = touch({ ...job, status: 'stopped', note: 'Stopped.' }, this.now());
          this.state.jobs = this.state.jobs.map((j) => j.id === id ? stopped : j);
          await this.persist();
          return stopped;
        }
        return job;
      }
      const updated = touch({ ...job, status: next, activity: undefined, note: 'Stopped.' }, this.now());
      this.state.jobs = this.state.jobs.map((j) => j.id === id ? updated : j);
      await this.persist();
      return updated;
    });
  }

  /** Resumes a paused job. If it waited for approval, only the matching scoped grant is accepted. Uncertain actions block resume until reviewed. */
  resumeJob(id: string, options: { grantId?: string } = {}): Promise<DurableJob> {
    return this.enqueue(async () => {
      await this.ensureReady();
      const now = this.now();
      const job = this.peekJob(id);
      if (!job) throw new Error('This job is no longer in the ledger.');
      if (hasPendingReconciliation(job)) throw new Error('An action may have completed before the app closed. Check the outcome and record it before resuming.');
      if (job.approval && job.approval.state !== 'approved' && job.approval.state !== 'denied' && job.status === 'paused' && job.recoveredAt) {
        throw new Error('This job waits for approval. Ask again for the action, then resume.');
      }
      if (job.approval?.state === 'approved' && job.approval.grantId) {
        const grant = this.state.grants[options.grantId ?? ''];
        if (!grant || grant.id !== job.approval.grantId || grant.jobId !== job.id || (grant.expiresAt !== undefined && grant.expiresAt < now)) {
          throw new Error('This job needs its matching approval grant before it can resume.');
        }
        grant.usedAt = now;
      }
      if (job.status !== 'paused' && job.status !== 'blocked') return job;
      const firstResume = job.resumedAt === undefined;
      const updated = touch({ ...job, status: 'running', note: undefined, recoveredAt: undefined, ...(firstResume ? { resumedAt: now } : {}) }, now);
      this.state.jobs = this.state.jobs.map((j) => j.id === id ? updated : j);
      await this.persist();
      return updated;
    });
  }

  async retryJob(id: string): Promise<DurableJob | undefined> {
    const job = await this.getJob(id);
    if (!job) return undefined;
    if (hasPendingReconciliation(job)) return this.updateJob(id, { status: 'blocked', note: 'Resolve the uncertain action before retrying.' });
    return this.updateJob(id, { status: 'queued', error: undefined, note: 'Queued to try again.', nextRetryAt: undefined, attempts: job.attempts + 1 });
  }

  saveCheckpoint(id: string, checkpoint: Record<string, string | number | boolean | undefined>, stepId?: string): Promise<void> {
    return this.mutate((state, now) => {
      const job = state.jobs.find((j) => j.id === id);
      if (!job) return;
      const version = job.checkpointVersion + 1;
      job.checkpointVersion = version;
      job.checkpoint = { ...checkpoint, version };
      if (stepId) job.steps = setStep(job, stepId, (s) => ({ ...s, checkpointVersion: version }));
      job.updatedAt = now;
    });
  }

  recordStepIntent(jobId: string, step: StepRunInput): Promise<void> {
    return this.mutate((state, now) => {
      const job = state.jobs.find((j) => j.id === jobId);
      if (!job) return;
      const idempotencyKey = step.idempotencyKey ?? `${jobId}:${step.id}`;
      const tool = step.tool ?? 'step';
      const argsPreview = step.argsPreview ? clipText(step.argsPreview, 300) : undefined;
      const token = step.idempotencyToken ?? actionToken(jobId, idempotencyKey, tool);
      const irreversible = step.irreversible ?? intentIrreversible({ tool, ...(argsPreview ? { argsPreview } : {}) });
      const intent = buildStepIntent(job, step, { idempotencyKey, idempotencyToken: token, irreversible, now });
      const previous = job.steps.find((s) => s.id === step.id);
      if (!previous || previous.attempts === 0) job.usage = { ...job.usage, steps: job.usage.steps + 1 };
      job.steps = upsertStep(job, { id: step.id, title: step.title, ...(step.tool ? { tool: step.tool } : {}) });
      job.steps = setStep(job, step.id, (s) => ({ ...s, title: clipText(step.title, 200), tool: step.tool ?? s.tool, status: 'running', intent, startedAt: s.startedAt ?? now, attempts: s.attempts + 1, error: undefined, pendingReason: undefined, reauthRequired: undefined, reauthReason: undefined }));
      job.updatedAt = now;
    });
  }

  recordStepReceipt(jobId: string, stepId: string, input: StepReceiptInput): Promise<CompletionReceipt | undefined> {
    return this.enqueue(async () => {
      await this.ensureReady();
      const now = this.now();
      const job = this.peekJob(jobId);
      if (!job) return undefined;
      const intent = job.steps.find((s) => s.id === stepId)?.intent;
      const receiptKey = input.receiptKey ?? input.idempotencyKey;
      const token = input.idempotencyToken ?? intent?.idempotencyToken;
      // A tool gate approval recorded while this step ran is the permission evidence for the final intent.
      const enrichedIntent = enrichPermission(intent, this.state.approvals, jobId);
      const receipt: CompletionReceipt = {
        stepId, idempotencyKey: receiptKey, committedAt: now, ok: input.ok, ...(token ? { idempotencyToken: token } : {}),
        summary: clipText(input.summary, 1500), digest: hashInput({ idempotencyKey: receiptKey, summary: input.summary, ok: input.ok }),
        ...(input.verification ? { verification: input.verification } : {}),
        ...(input.observedEffect ? { observedEffect: clipText(input.observedEffect, 500) } : {}),
        ...(input.rollback ? { rollback: clipText(input.rollback, 300) } : {}),
        ...(enrichedIntent?.actor ? { actor: enrichedIntent.actor } : {}),
      };
      const updated: DurableJob = {
        ...job, updatedAt: now,
        steps: setStep(job, stepId, (s) => ({
          ...s, status: input.ok ? 'done' : 'failed', receipt, error: input.ok ? undefined : clipText(input.summary, 400), finishedAt: now,
          output: input.output !== undefined ? clipText(input.output, MAX_JOB_TEXT) : s.output,
          outputRef: input.outputRef ?? s.outputRef, intent: enrichedIntent ?? s.intent,
        })),
        usage: { ...job.usage, toolCalls: job.usage.toolCalls + (intent && intent.tool !== 'step' ? 1 : 0) },
        activityLog: pushLog(job, input.ok ? `Done: ${input.summary}` : `Failed: ${input.summary}`),
      };
      this.state.jobs = this.state.jobs.map((j) => j.id === jobId ? updated : j);
      await this.persist();
      return receipt;
    });
  }

  failStep(jobId: string, stepId: string, error: string): Promise<void> {
    return this.mutate((state, now) => {
      const job = state.jobs.find((j) => j.id === jobId);
      if (!job) return;
      job.steps = setStep(job, stepId, (s) => ({ ...s, status: 'failed', error: clipText(error, 400), finishedAt: now }));
      job.updatedAt = now;
    });
  }

  /** Marks a step with an uncertain external outcome as waiting for review and blocks its job. */
  markPendingReconciliation(jobId: string, stepId: string, reason = RECONCILE_NOTE): Promise<void> {
    return this.mutate((state, now) => {
      const job = state.jobs.find((j) => j.id === jobId);
      if (!job) return;
      job.steps = setStep(job, stepId, (s) => ({ ...s, status: 'pending_reconciliation', pendingReason: reason, error: undefined }));
      job.status = 'blocked';
      job.activity = undefined;
      job.note = reason;
      job.updatedAt = now;
      job.activityLog = pushLog(job, 'Stopped for review: action outcome unknown');
    });
  }

  /** Lists actions that wait for a person to confirm whether they completed. */
  listPendingReconciliations(jobId?: string): Promise<ReconciliationItem[]> {
    return this.enqueue(async () => {
      await this.ensureReady();
      return this.state.jobs.filter((job) => !jobId || job.id === jobId).flatMap(pendingReconciliationItems);
    });
  }

  /** Records what a person checked: committed saves a receipt, not committed unlocks only after fresh re-authorization. */
  reconcileStep(jobId: string, stepId: string, input: { committed: boolean; summary?: string }): Promise<DurableJob | undefined> {
    return this.enqueue(async () => {
      await this.ensureReady();
      const job = this.peekJob(jobId);
      if (!job) return undefined;
      const updated = applyReconciliation(job, { stepId, committed: input.committed, ...(input.summary !== undefined ? { summary: input.summary } : {}), now: this.now() });
      if (!updated) return job;
      this.state.jobs = this.state.jobs.map((j) => j.id === jobId ? updated : j);
      await this.persist();
      return updated;
    });
  }

  /**
   * Records an explicit fresh approval for an irreversible step that a person marked not completed after a restart.
   * Without a valid approval record, grant or direct user confirmation this throws and nothing can replay.
   */
  authorizeStepReplay(jobId: string, stepId: string, input: { grantId?: string; approvalRequestId?: string; confirmedByUser?: boolean; note?: string } = {}): Promise<DurableJob | undefined> {
    return this.enqueue(async () => {
      await this.ensureReady();
      const logged = applyStepReauthorization(this.state, { jobId, stepId, now: this.now(), evidence: input });
      if (!logged) return undefined;
      this.state.jobs = this.state.jobs.map((j) => j.id === jobId ? logged : j);
      await this.persist();
      return logged;
    });
  }

  /** Runs a step at most once. A prior committed receipt is returned and the action is not called again. */
  async runStepOnce<T>(jobId: string, step: StepRunInput, action: (context: StepActionContext) => Promise<StepActionOutput<T>>): Promise<StepOnceResult<T>> {
    const job = await this.getJob(jobId);
    if (!job) throw new Error('This job is no longer in the ledger.');
    const key = step.idempotencyKey ?? `${jobId}:${step.id}`;
    const blocked = await pendingStepResult<T>(this, { jobId, job, stepId: step.id });
    if (blocked) return blocked;
    const reauth = reauthBlockerFor(job, step);
    if (reauth.required) return { reused: false, blocked: true, needsReauthorization: true, reason: reauth.reason ?? REAUTH_NOTE };
    const done = committedReceipt(job, key) ?? (step.receiptKey ? committedReceipt(job, step.receiptKey) : undefined);
    if (done) return { reused: true, receipt: done };
    const token = step.idempotencyToken ?? actionToken(jobId, key, step.tool ?? 'step');
    // A generic step with no tool is a safe local step. A named tool uses its own side-effect rule unless the caller set one.
    const irreversible = step.irreversible ?? (step.tool ? isIrreversibleTool(step.tool) : false);
    const parsedArgs = parseArgsPreview(step.argsPreview);
    let sideEffect = false;
    try { sideEffect = step.tool ? isSideEffectTool(step.tool, parsedArgs) : false; } catch { sideEffect = true; }
    const mutating = irreversible || sideEffect;
    await this.recordStepIntent(jobId, { ...step, irreversible, idempotencyKey: key, idempotencyToken: token });
    const shared = {
      idempotencyKey: key, idempotencyToken: token, ...(step.receiptKey ? { receiptKey: step.receiptKey } : {}),
    };
    try {
      const context: StepActionContext = { jobId, stepId: step.id, idempotencyKey: key, idempotencyToken: token };
      const out = await action(context);
      return await completeStepExecution(this, { jobId, stepId: step.id, tool: step.tool ?? 'step', irreversible, mutating, shared, out });
    } catch (error) {
      await recordStepFailure(this, { jobId, stepId: step.id, error });
      throw error;
    }
  }

  /** Records an approval wait. If a job owns this chat, the job moves to waiting_approval. */
  requestApproval(input: { requestId: string; tool: string; risk: string; chatId?: string; scope?: string; inputSummary?: string; timeoutMs?: number; idempotencyKey?: string; jobId?: string }): Promise<void> {
    return this.mutate((state, now) => {
      const job = input.jobId
        ? state.jobs.find((j) => j.id === input.jobId)
        : input.chatId
          ? [...state.jobs].reverse().find((j) => j.owner?.chatId === input.chatId && (j.status === 'running' || j.status === 'queued'))
          : undefined;
      const approval: ApprovalRecord = {
        requestId: input.requestId, state: 'waiting', tool: input.tool, scope: input.scope ?? input.chatId ?? 'once',
        requestedAt: now, ...(input.chatId ? { chatId: input.chatId } : {}), ...(input.inputSummary ? { inputSummary: clipText(input.inputSummary, 300) } : {}),
        ...(input.timeoutMs !== undefined ? { timeoutMs: input.timeoutMs } : {}), ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
        ...(job ? { jobId: job.id } : {}),
      };
      state.approvals[input.requestId] = approval;
      if (job && ['queued', 'running'].includes(job.status)) {
        const jobApproval: JobApproval = { requestId: approval.requestId, state: 'waiting', tool: approval.tool, scope: approval.scope, requestedAt: now, ...(approval.idempotencyKey ? { idempotencyKey: approval.idempotencyKey } : {}) };
        job.approval = jobApproval;
        job.status = 'waiting_approval';
        job.activity = `Waiting for approval: ${approval.tool}`;
        job.updatedAt = now;
      }
    });
  }

  /** Answers a pending approval. Approved issues one scoped grant (random id) tied to the request and tool. */
  answerApproval(requestId: string, status: Exclude<ApprovalStatus, 'waiting'>, nowInput?: number): Promise<ApprovalRecord | undefined> {
    return this.enqueue(async () => {
      await this.ensureReady();
      const now = nowInput ?? this.now();
      const record = this.state.approvals[requestId];
      if (!record || record.state !== 'waiting') return record;
      const next: ApprovalRecord = { ...record, state: status, answeredAt: now };
      let grant: ScopedGrant | undefined;
      if (status === 'approved') {
        grantSequence += 1;
        grant = issueGrant(this.state, { requestId, tool: record.tool, scope: record.scope, ...(record.jobId ? { jobId: record.jobId } : {}), now, sequence: grantSequence });
        next.grantId = grant.id;
      }
      this.state.approvals[requestId] = next;
      if (record.jobId) {
        this.state.jobs = this.state.jobs.map((job) => {
          if (job.id !== record.jobId) return job;
          const approval: JobApproval = { ...(job.approval ?? { requestId, tool: record.tool, scope: record.scope, requestedAt: record.requestedAt }), state: status, answeredAt: now, ...(next.grantId ? { grantId: next.grantId } : {}) };
          if (job.approval?.requestId !== requestId && job.approval) return job;
          const baseStatus: JobStatus = job.status === 'waiting_approval' ? (status === 'approved' ? 'paused' : 'blocked') : job.status;
          // A fresh approval after a restart is also the explicit re-authorization for matching irreversible steps.
          const reauthSteps = status === 'approved' ? job.steps.filter((s) => s.reauthRequired && s.intent?.tool === record.tool) : [];
          const reauthorizations = reauthSteps.length
            ? {
              ...(job.reauthorizations ?? {}),
              ...Object.fromEntries(reauthSteps.flatMap((s) => s.intent ? [[canonicalKeyFor(s.intent), {
                authorizedAt: now, confirmation: 'approval' as const, approvalRequestId: requestId, ...(next.grantId ? { grantId: next.grantId } : {}),
              }]] : [])),
            }
            : job.reauthorizations;
          const steps = reauthSteps.length
            ? job.steps.map((s) => s.reauthRequired && s.intent?.tool === record.tool ? { ...s, reauthRequired: false, reauthReason: undefined } : s)
            : job.steps;
          return touch({
            ...job, steps, approval, status: baseStatus, updatedAt: now,
            ...(reauthorizations ? { reauthorizations } : {}),
            ...(status === 'approved'
              ? { note: 'Approved. Resume to continue.', activity: undefined, activityLog: pushLog(job, `Approved: ${record.tool}`) }
              : { note: status === 'timed_out' ? 'Approval request timed out.' : 'Approval was denied.', activity: undefined, activityLog: pushLog(job, `${status === 'timed_out' ? 'Timed out' : 'Denied'}: ${record.tool}`) }),
          }, now);
        });
      }
      await this.persist();
      return next;
    });
  }

  /** Called by the approval service when the in-app prompt resolves. */
  resolveApproval(requestId: string, decision: 'once' | 'chat' | 'run' | 'always' | 'deny' | 'timed_out'): Promise<ApprovalRecord | undefined> {
    if (decision === 'timed_out') return this.answerApproval(requestId, 'timed_out');
    return this.answerApproval(requestId, decision === 'deny' ? 'denied' : 'approved');
  }

  /** Marks stale waits as timed out so they do not stay "waiting" forever. */
  expireApprovals(maxAgeMs = MAX_APPROVAL_AGE_MS, now = this.now()): Promise<string[]> {
    const expired: string[] = [];
    return this.mutate((state) => {
      for (const record of Object.values(state.approvals)) {
        if (record.state !== 'waiting' || now - record.requestedAt < maxAgeMs) continue;
        expired.push(record.requestId);
        state.approvals[record.requestId] = { ...record, state: 'timed_out', answeredAt: now };
        if (record.jobId) {
          state.jobs = state.jobs.map((job) => job.id === record.jobId && job.status === 'waiting_approval'
            ? { ...job, status: 'blocked', note: 'Approval request timed out.', updatedAt: now, approval: job.approval ? { ...job.approval, state: 'timed_out', answeredAt: now } : undefined }
            : job);
        }
      }
    }).then(() => expired);
  }

  getGrant(id: string): ScopedGrant | undefined { return this.state.grants[id]; }
  recoverAfterRestart(): Promise<string[]> {
    return this.enqueue(async () => {
      await this.ensureReady();
      const { state, recovered } = recoverInterrupted(this.state, this.now());
      this.state = state;
      if (recovered.length) await this.persist();
      return recovered;
    });
  }
}

