/**
 * Role runner: one role at a time, working through a persisted task queue (see src/tasks/taskQueue.ts). Before every step it
 * asks roleLimits whether the role may go on (time, steps, spending, and the person's stop). A task that needs the person's
 * answer is handed off (src/tasks/handoff.ts) and the queue moves on. Notices come from src/tasks/roleNotices.ts.
 *
 * The storage and the step executor are injected, so the runner is tested without a device. The state is saved after every
 * change, so a role that was running when the app closed is shown as stopped when the app opens again.
 */
import { createQueue, nextPendingTask, runQueue, type QueueTask, type TaskOutcome, type TaskQueue } from '../tasks/taskQueue';
import { answerTask } from '../tasks/handoff';
import { roleNotices, type RoleNotice } from '../tasks/roleNotices';
import { checkProfileLimit, type RoleProfile } from './roleProfile';
import type { LimitVerdict } from './roleLimits';

export interface RoleUsageState { elapsedMs: number; actions: number; spendCents: number; stopped: boolean }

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
}

/** What one step returns: the outcome for the queue, the text it produced, and what the step cost in cents. */
export interface StepResult { outcome: TaskOutcome; result?: string; spendCents?: number }
/** Runs one step. The profile tells the executor which tools it may offer the model. */
export type StepExecutor = (goal: string, task: QueueTask, profile: RoleProfile) => Promise<StepResult>;

export interface RoleStorage { load(): Promise<string | null>; save(value: string): Promise<void> }

export interface RoleRunnerDeps {
  storage: RoleStorage;
  execute: StepExecutor;
  now: () => number;
  onChange?: (state: RoleRunState | null) => void;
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

export class RoleRunner {
  private state: RoleRunState | null = null;
  private loaded = false;

  constructor(private readonly deps: RoleRunnerDeps) {}

  /** Reads the saved state once. A role that was running is shown as stopped. */
  async load(): Promise<RoleRunState | null> {
    if (this.loaded) return this.state;
    this.loaded = true;
    const raw = await this.deps.storage.load();
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as RoleRunState;
        this.state = parsed.running ? { ...parsed, running: false, stopReason: INTERRUPTED } : parsed;
      } catch {
        this.state = null;
      }
    }
    this.deps.onChange?.(this.state);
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
    };
    await this.persist();
    return this.state;
  }

  /** The person's answer to a waiting task. The task goes back in line; call run() to continue. */
  async answer(taskId: string, text: string): Promise<RoleRunState> {
    const s = this.require();
    const next = answerTask(s.queue, taskId, text);
    if (next === s.queue) throw new Error(`Task ${taskId} is not waiting for an answer.`);
    s.queue = next;
    await this.persist();
    return s;
  }

  /** The stop button. Takes effect before the next step; a step already in progress finishes. */
  async stop(): Promise<RoleRunState | null> {
    await this.load();
    if (!this.state) return null;
    this.state.usage.stopped = true;
    if (!this.state.running) this.state.stopReason = LIMIT_TEXT.stopped;
    await this.persist();
    return this.state;
  }

  /** Notices for the person: tasks that need an answer, and tasks that stopped for good. */
  notices(): RoleNotice[] {
    return this.state ? roleNotices(this.state.queue) : [];
  }

  /** Works through pending tasks in order until none is left, a limit is hit, or the person stops the role. */
  async run(): Promise<RoleRunState> {
    const s = this.require();
    if (s.running) return s;
    if (s.usage.stopped) { s.stopReason = LIMIT_TEXT.stopped; await this.persist(); return s; }
    s.running = true;
    s.stopReason = null;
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
        let limitText: string | null = null;
        const done = await runQueue({ tasks: [next] }, async (task) => {
          const verdict = checkProfileLimit(s.profile, usageNow());
          if (!verdict.ok) throw new LimitStop(LIMIT_TEXT[verdict.reason]);
          s.usage.actions += 1;
          try {
            const result = await this.deps.execute(s.goals[task.id] ?? '', task, s.profile);
            s.usage.spendCents += result.spendCents ?? 0;
            if (result.result !== undefined) s.results[task.id] = result.result;
            return result.outcome;
          } catch (error) {
            return { kind: 'failed', error: error instanceof Error ? error.message : 'The step failed.' };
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
      await this.persist();
    }
    return s;
  }

  private require(): RoleRunState {
    if (!this.state) throw new Error('No role has been started.');
    return this.state;
  }

  private async persist(): Promise<void> {
    await this.deps.storage.save(JSON.stringify(this.state));
    this.deps.onChange?.(this.state);
  }
}
