/**
 * Role runner: one role at a time, working through a persisted task queue (see src/tasks/taskQueue.ts). Before every step it
 * asks roleLimits whether the role may go on (time, steps, spending, and the person's stop). A task that needs the person's
 * answer is handed off (src/tasks/handoff.ts) and the queue moves on. Notices come from src/tasks/roleNotices.ts.
 *
 * Each tool call a step makes leaves a receipt (src/roles/roleReceipts.ts), saved as it happens. A role that was running
 * when the app closed is shown as stopped; a task that had no side effect goes back in line, and one that already made a
 * change waits for the person instead of repeating the change. Pause, resume and retry work on the same saved state.
 *
 * The storage and the step executor are injected, so the runner is tested without a device.
 */
import { withScreenAwake } from '../atlasTools/runtimePower';
import { createQueue, nextPendingTask, runQueue, type QueueTask, type TaskOutcome, type TaskQueue } from '../tasks/taskQueue';
import { answerTask } from '../tasks/handoff';
import { roleNotices, type RoleNotice } from '../tasks/roleNotices';
import { checkProfileLimit, type RoleProfile } from './roleProfile';
import type { LimitVerdict } from './roleLimits';
import { argsHash, committedTools, receiptPreview, type RoleReceipt } from './roleReceipts';
import { setActiveRoleJobId } from './roleJobContext';

export interface RoleUsageState { elapsedMs: number; actions: number; spendCents: number; stopped: boolean }

export type RolePhase = 'idle' | 'thinking' | 'running' | 'awaiting_permission' | 'paused' | 'failed' | 'done';

export interface RoleCheckpoint {
  taskId: string | null;
  attempt: number;
  phase: RolePhase;
  updatedAt: number;
}

export interface RoleRunState {
  profile: RoleProfile;
  /** The goal text for each task id, as the person wrote it. */
  goals: Record<string, string>;
  /** The text a finished step returned, for each task id. */
  results: Record<string, string>;
  queue: TaskQueue;
  usage: RoleUsageState;
  running: boolean;
  /** Why the role stopped, in plain words. Null while it has not stopped. */
  stopReason: string | null;
  /** Saved tool receipts, in order. Older saved states have none. */
  receipts?: RoleReceipt[];
  /** Where the run is now, for the workbench and recovery. */
  checkpoint?: RoleCheckpoint | null;
  /** The last tool the role used, if any. */
  lastTool?: string | null;
  /** The shared durable ledger job that mirrors this role run (audit A01). */
  jobId?: string;
}

/** The shared ledger hooks a role store can inject; tests leave it out. */
export interface RoleLedger {
  /** Starts or resumes the ledger job for this role run and returns its id. */
  begin(profile: RoleProfile, goals: string[]): Promise<string | undefined>;
  /** Mirrors the latest role state into the ledger; never throws. */
  sync(jobId: string, state: RoleRunState): Promise<void>;
}

/** What one step returns: the outcome for the queue, the text it produced, and what the step cost in cents. */
export interface StepResult { outcome: TaskOutcome; result?: string; spendCents?: number; receipts?: RoleReceipt[] }
/** Runs one step. The profile tells the executor which tools it may offer the model. */
export type StepExecutor = (goal: string, task: QueueTask, profile: RoleProfile) => Promise<StepResult>;

export interface RoleStorage { load(): Promise<string | null>; save(value: string): Promise<void> }

export interface RoleRunnerDeps {
  storage: RoleStorage;
  execute: StepExecutor;
  now: () => number;
  onChange?: (state: RoleRunState | null) => void;
  /** Optional shared durable ledger (audit A01). */
  ledger?: RoleLedger;
}

const LIMIT_TEXT: Record<Exclude<LimitVerdict, { ok: true }>['reason'], string> = {
  stopped: 'Stopped by the person.',
  'invalid-limits': 'The role limits are not valid, so the role did not run.',
  time: 'Time limit reached.',
  actions: 'Step limit reached.',
  spend: 'Spending limit reached.',
};

/** Thrown inside a queue step when a limit is hit, so the queue stops at once and the task stays pending. */
class LimitStop extends Error {
  constructor(readonly reason: string) { super(reason); }
}

const INTERRUPTED = 'The app closed while this role was running. Start it again to continue.';
const MAX_RECEIPTS = 300;

/** The plain question a recovered task shows when a change already ran before the app closed. */
function recoveryQuestion(tools: string[]): string {
  return `The app closed after this task already ran: ${tools.join(', ')}. Check the result, then answer "retry" to run this task again.`;
}

/** Marks an interrupted task: a committed change waits for the person; read-only work goes back in line. */
function recoverTask(task: QueueTask, receipts: RoleReceipt[]): QueueTask {
  const ran = committedTools(receipts, task.id);
  if (ran.length > 0) return { ...task, status: 'waiting', question: recoveryQuestion(ran) };
  return { ...task, status: 'pending' };
}

/** Reads saved state, marking a run that was active when the app closed. Returns the state and whether a task changed. */
function recoverSaved(parsed: RoleRunState): { state: RoleRunState; changed: boolean } {
  if (!parsed.running) return { state: parsed, changed: false };
  const receipts = parsed.receipts ?? [];
  const tasks = parsed.queue.tasks.map((task) => {
    if (task.status === 'running') return recoverTask(task, receipts);
    if (task.status === 'pending' && parsed.checkpoint?.taskId === task.id) {
      const ran = committedTools(receipts, task.id);
      if (ran.length > 0) return { ...task, status: 'waiting' as const, question: recoveryQuestion(ran) };
    }
    return task;
  });
  return {
    changed: true,
    state: {
      ...parsed,
      queue: { ...parsed.queue, tasks },
      running: false,
      stopReason: INTERRUPTED,
      checkpoint: parsed.checkpoint ? { ...parsed.checkpoint, phase: 'paused' } : parsed.checkpoint,
    },
  };
}

/** The phase after a run stops: waiting tasks need the person, failed tasks need a retry, done tasks are finished. */
function finalPhase(s: RoleRunState, reason: string | null): RolePhase {
  const tasks = s.queue.tasks;
  if (reason === LIMIT_TEXT.stopped) return 'paused';
  if (tasks.some((t) => t.status === 'waiting')) return 'awaiting_permission';
  if (tasks.some((t) => t.status === 'failed')) return 'failed';
  if (reason) return 'paused';
  return tasks.every((t) => t.status === 'done') ? 'done' : 'idle';
}

export class RoleRunner {
  private state: RoleRunState | null = null;
  private loaded = false;

  constructor(private readonly deps: RoleRunnerDeps) {}

  /** Reads the saved state once. A role that was running is shown as stopped and its unfinished work is recovered. */
  async load(): Promise<RoleRunState | null> {
    if (this.loaded) return this.state;
    this.loaded = true;
    const raw = await this.deps.storage.load();
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as RoleRunState;
        const saved = recoverSaved(parsed);
        this.state = saved.changed ? saved.state : parsed;
        if (saved.changed) await this.deps.storage.save(JSON.stringify(this.state));
      } catch {
        this.state = null;
      }
    }
    this.deps.onChange?.(this.state);
    await this.syncLedger();
    return this.state;
  }

  current(): RoleRunState | null { return this.state; }

  /** Starts a role with one task per goal. Refused while another role is running. Does not run the tasks: call run(). */
  async start(profile: RoleProfile, goals: string[]): Promise<RoleRunState> {
    await this.load();
    if (this.state?.running) throw new Error('A role is already running. Stop it first.');
    const cleaned = goals.map((g) => g.trim()).filter(Boolean);
    if (cleaned.length === 0) throw new Error('A role needs at least one task.');
    const ids = cleaned.map((_, i) => `t${i + 1}`);
    const goalMap: Record<string, string> = {};
    ids.forEach((id, i) => { goalMap[id] = cleaned[i]; });
    this.state = {
      profile,
      goals: goalMap,
      results: {},
      queue: createQueue(ids.map((id) => ({ id, maxAttempts: 3 }))),
      usage: { elapsedMs: 0, actions: 0, spendCents: 0, stopped: false },
      running: false,
      stopReason: null,
      receipts: [],
      checkpoint: { taskId: null, attempt: 0, phase: 'idle', updatedAt: this.deps.now() },
      lastTool: null,
    };
    if (this.deps.ledger) {
      try { this.state.jobId = await this.deps.ledger.begin(profile, cleaned); } catch { /* ledger is bookkeeping only */ }
    }
    await this.persist();
    return this.state;
  }

  /** The person's answer to a waiting task. The task goes back in line; call run() to continue. */
  async answer(taskId: string, text: string): Promise<RoleRunState> {
    const s = this.require();
    const next = answerTask(s.queue, taskId, text);
    if (next === s.queue) throw new Error(`Task ${taskId} is not waiting for an answer.`);
    s.queue = next;
    if (s.usage.stopped) s.usage.stopped = false;
    await this.persist();
    return s;
  }

  /** Saves one tool receipt as soon as its call completes, even in the middle of a step. */
  recordReceipt(receipt: RoleReceipt): void {
    const s = this.state;
    if (!s) return;
    const list = s.receipts ?? (s.receipts = []);
    if (list.some((r) => r.key === receipt.key)) return;
    list.push(receipt);
    if (list.length > MAX_RECEIPTS) list.splice(0, list.length - MAX_RECEIPTS);
    s.lastTool = receipt.tool;
    if (s.checkpoint) s.checkpoint = { ...s.checkpoint, updatedAt: this.deps.now() };
    void this.persist();
  }

  /** The stop or pause button. Takes effect before the next step; a step already in progress finishes. */
  async stop(): Promise<RoleRunState | null> {
    await this.load();
    if (!this.state) return null;
    this.state.usage.stopped = true;
    if (!this.state.running) this.state.stopReason = LIMIT_TEXT.stopped;
    if (this.state.checkpoint) this.state.checkpoint = { ...this.state.checkpoint, phase: 'paused', updatedAt: this.deps.now() };
    await this.persist();
    return this.state;
  }

  /** Pause is the same saved stop: the next resume continues from the same queue and receipts. */
  async pause(): Promise<RoleRunState | null> { return this.stop(); }

  /** Clears a person's pause and runs again. Remaining work resumes from the saved state. */
  async resume(): Promise<RoleRunState> {
    const s = this.require();
    if (s.running) return s;
    s.usage.stopped = false;
    s.stopReason = null;
    await this.persist();
    return this.run();
  }

  /** Puts every failed task back in line with fresh tries, then runs again. Saved results stay. */
  async retryFailed(): Promise<RoleRunState> {
    const s = this.require();
    if (s.running) return s;
    s.queue = { tasks: s.queue.tasks.map((t) => (t.status === 'failed' ? { ...t, status: 'pending' as const, attempts: 0, error: undefined } : t)) };
    s.usage.stopped = false;
    s.stopReason = null;
    await this.persist();
    return this.run();
  }

  /** Notices for the person: tasks that need an answer, and tasks that stopped for good. */
  notices(): RoleNotice[] {
    return this.state ? roleNotices(this.state.queue) : [];
  }

  /** Works through pending tasks in order until none is left, a limit is hit, or the person stops the role. */
  run(): Promise<RoleRunState> {
    return withScreenAwake('role', () => this.work());
  }

  private async work(): Promise<RoleRunState> {
    const s = this.require();
    if (s.running) return s;
    if (s.usage.stopped) { s.stopReason = LIMIT_TEXT.stopped; await this.persist(); return s; }
    s.running = true;
    s.stopReason = null;
    s.checkpoint = { ...(s.checkpoint ?? { attempt: 0, taskId: null }), phase: 'running', updatedAt: this.deps.now() };
    const t0 = this.deps.now();
    const base = s.usage.elapsedMs;
    const usageNow = () => ({
      minutes: (base + this.deps.now() - t0) / 60_000,
      actions: s.usage.actions,
      spendCents: s.usage.spendCents,
      stopped: s.usage.stopped,
    });
    await this.persist();

    let reason: string | null = null;
    try {
      for (let next = nextPendingTask(s.queue); next; next = nextPendingTask(s.queue)) {
        const before = checkProfileLimit(s.profile, usageNow());
        if (!before.ok) { reason = LIMIT_TEXT[before.reason]; break; }
        const id = next.id;
        s.checkpoint = { taskId: id, attempt: next.attempts + 1, phase: 'thinking', updatedAt: this.deps.now() };
        s.lastTool = null;
        await this.persist();
        let limitText: string | null = null;
        const done = await runQueue({ tasks: [next] }, async (task) => {
          const verdict = checkProfileLimit(s.profile, usageNow());
          if (!verdict.ok) throw new LimitStop(LIMIT_TEXT[verdict.reason]);
          s.usage.actions += 1;
          setActiveRoleJobId(s.jobId);
          try {
            const result = await this.deps.execute(s.goals[task.id] ?? '', task, s.profile);
            if (result.receipts?.length) result.receipts.forEach((r) => this.mergeReceipt(r));
            s.usage.spendCents += result.spendCents ?? 0;
            if (result.result !== undefined) s.results[task.id] = result.result;
            if (result.outcome.kind === 'done') this.addCompletionReceipt(task, result.result ?? '');
            this.syncCheckpointAfterOutcome(id, task, result.outcome);
            return result.outcome;
          } catch (error) {
            return { kind: 'failed', error: error instanceof Error ? error.message : 'The step failed.' };
          } finally {
            setActiveRoleJobId(undefined);
          }
        }).catch((error: unknown) => {
          if (error instanceof LimitStop) { limitText = error.reason; return null; }
          throw error;
        });
        if (!done) { reason = limitText; break; }
        s.queue = { tasks: s.queue.tasks.map((t) => (t.id === id ? (done.tasks[0] as QueueTask) : t)) };
        await this.persist();
      }
    } finally {
      s.usage.elapsedMs = base + this.deps.now() - t0;
      s.running = false;
      s.stopReason = reason ?? (s.usage.stopped ? LIMIT_TEXT.stopped : null);
      const phase = finalPhase(s, s.stopReason);
      s.checkpoint = { taskId: null, attempt: 0, phase, updatedAt: this.deps.now() };
      await this.persist();
    }
    return s;
  }

  private mergeReceipt(receipt: RoleReceipt): void {
    const s = this.state;
    if (!s) return;
    const list = s.receipts ?? (s.receipts = []);
    if (!list.some((r) => r.key === receipt.key)) list.push(receipt);
    if (list.length > MAX_RECEIPTS) list.splice(0, list.length - MAX_RECEIPTS);
    s.lastTool = receipt.tool;
  }

  /** One receipt per finished task: the proof that the task's result came from an approved reviewer. */
  private addCompletionReceipt(task: QueueTask, result: string): void {
    const s = this.state;
    if (!s) return;
    const key = `complete:${task.id}`;
    const list = s.receipts ?? (s.receipts = []);
    if (list.some((r) => r.key === key)) return;
    list.push({
      id: `done-${task.id}`,
      key,
      taskId: task.id,
      attempt: task.attempts,
      tool: 'task.complete',
      argsHash: argsHash(s.goals[task.id] ?? ''),
      risk: 'read',
      status: 'done',
      at: this.deps.now(),
      resultPreview: receiptPreview(result),
    });
  }

  private syncCheckpointAfterOutcome(taskId: string, task: QueueTask, outcome: TaskOutcome): void {
    const s = this.state;
    if (!s) return;
    const phase: RolePhase = outcome.kind === 'ask' ? 'awaiting_permission' : outcome.kind === 'failed' ? 'failed' : 'running';
    s.checkpoint = { taskId, attempt: task.attempts, phase, updatedAt: this.deps.now() };
  }

  private require(): RoleRunState {
    if (!this.state) throw new Error('No role has been started.');
    return this.state;
  }

  private async persist(): Promise<void> {
    await this.deps.storage.save(JSON.stringify(this.state));
    this.deps.onChange?.(this.state);
    await this.syncLedger();
  }

  /** Mirrors the current state into the shared durable ledger; a ledger failure never stops the role. */
  private async syncLedger(): Promise<void> {
    const id = this.state?.jobId;
    if (!id || !this.deps.ledger) return;
    try { await this.deps.ledger.sync(id, this.state as RoleRunState); } catch { /* ledger bookkeeping only */ }
  }
}
