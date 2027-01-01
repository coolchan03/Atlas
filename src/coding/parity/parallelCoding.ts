/** Parallel coding queue: bounded workers, isolated worktrees, retries, merge queue and rollback on failed tests. */
import type { WorktreeManager } from './worktrees';
import { safeWorktreeSlug } from './worktrees';
import type { AdminPolicy } from '../../admin/types';
import { evaluatePolicy } from '../../admin/policy';
import { boundText, clampInt, safeMessage } from './util';

export type ParallelJobStatus =
  | 'queued' | 'running' | 'retrying' | 'done' | 'failed' | 'stopped' | 'cancelled'
  | 'merged' | 'conflict' | 'tests_failed';

export interface ParallelCodingJob {
  id: string;
  title: string;
  prompt?: string;
}

export interface ExecutionContext {
  worktreePath: string;
  branch: string;
  signal: AbortSignal;
  report?: (message: string) => void;
}

export interface CodingExecutionResult {
  summary?: string;
  diff?: string;
  changedFiles?: string[];
}

export interface MergeInput {
  sourceBranch: string;
  targetBranch: string;
  worktreePath: string;
  job: ParallelCodingJob;
  signal: AbortSignal;
}

export interface RollbackInput {
  sourceBranch: string;
  targetBranch: string;
  worktreePath: string;
  job: ParallelCodingJob;
  reason: string;
}

export interface TestInput {
  branch: string;
  worktreePath: string;
  job: ParallelCodingJob;
  signal: AbortSignal;
}

/** External coding engine boundary. Real implementations live outside this module. */
export interface CodingExecutor {
  run(job: ParallelCodingJob, context: ExecutionContext): Promise<CodingExecutionResult>;
  merge(input: MergeInput): Promise<{ conflicts?: string[] }>;
  rollback(input: RollbackInput): Promise<void>;
  runTests?(input: TestInput): Promise<{ passed: boolean; output?: string }>;
}

export interface ParallelCodingOptions {
  maxConcurrent?: number;
  maxWorkers?: number;
  maxJobs?: number;
  maxRetries?: number;
  targetBranch?: string;
  maxDiffChars?: number;
  policy?: AdminPolicy;
}

export interface ParallelRunOptions {
  approved?: boolean;
}

export interface ParallelJobRun {
  job: ParallelCodingJob;
  status: ParallelJobStatus;
  attempts: number;
  branch?: string;
  worktreePath?: string;
  error?: string;
  summary?: string;
  diff?: string;
  diffTruncated?: boolean;
  changedFiles: string[];
  tests?: { passed: boolean; output?: string };
  mergeConflicts?: string[];
}

export interface ParallelEvent {
  at: number;
  type: string;
  jobId?: string;
  message: string;
}

export interface ParallelRunSnapshot {
  id: string;
  status: 'requires_approval' | 'running' | 'completed' | 'completed_with_failures' | 'stopped';
  targetBranch: string;
  maxConcurrent: number;
  runs: ParallelJobRun[];
  events: ParallelEvent[];
}

const MAX_EVENTS = 500;
let runCounter = 0;

function cloneSnapshot(snapshot: ParallelRunSnapshot): ParallelRunSnapshot {
  return {
    ...snapshot,
    runs: snapshot.runs.map((run) => ({ ...run, job: { ...run.job }, changedFiles: [...run.changedFiles], mergeConflicts: run.mergeConflicts ? [...run.mergeConflicts] : undefined })),
    events: snapshot.events.map((event) => ({ ...event })),
  };
}

function validateJobs(jobs: readonly ParallelCodingJob[], maxJobs: number): void {
  if (!jobs.length) throw new Error('At least one coding job is needed.');
  if (jobs.length > maxJobs) throw new Error(`At most ${maxJobs} coding jobs can run at once.`);
  const ids = new Set<string>();
  for (const job of jobs) {
    if (!job || typeof job.id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,47}$/.test(job.id)) {
      throw new Error('Each coding job needs a safe id (letters, numbers, dot, dash, underscore).');
    }
    if (ids.has(job.id)) throw new Error(`Duplicate coding job id: ${job.id}`);
    ids.add(job.id);
    if (typeof job.title !== 'string' || !job.title.trim()) throw new Error('Each coding job needs a title.');
    safeWorktreeSlug(job.title);
  }
}

function stopError(error: unknown): boolean {
  return error instanceof Error && (error.name === 'AbortError' || /aborted|stopped|cancelled/i.test(error.message));
}

export class ParallelCodingCoordinator {
  private readonly worktrees: WorktreeManager;
  private readonly executor: CodingExecutor;
  private readonly maxConcurrent: number;
  private readonly maxWorkers: number;
  private readonly maxJobs: number;
  private readonly maxRetries: number;
  private readonly targetBranch: string;
  private readonly maxDiffChars: number;
  private readonly policy?: AdminPolicy;
  private listeners = new Set<(snapshot: ParallelRunSnapshot) => void>();
  private current: ParallelRunSnapshot | null = null;
  private active = false;
  private stopRequested = false;
  private controllers = new Map<string, AbortController>();

  constructor(worktrees: WorktreeManager, executor: CodingExecutor, options: ParallelCodingOptions = {}) {
    this.worktrees = worktrees;
    this.executor = executor;
    this.maxWorkers = clampInt(options.maxWorkers, 4, [1, 8]);
    this.maxConcurrent = Math.min(this.maxWorkers, clampInt(options.maxConcurrent, 2, [1, this.maxWorkers]));
    this.maxJobs = clampInt(options.maxJobs, 12, [1, 32]);
    this.maxRetries = clampInt(options.maxRetries, 1, [0, 3]);
    this.targetBranch = options.targetBranch?.trim() || 'main';
    this.maxDiffChars = clampInt(options.maxDiffChars, 20_000, [500, 100_000]);
    this.policy = options.policy;
  }

  subscribe(listener: (snapshot: ParallelRunSnapshot) => void): () => void {
    this.listeners.add(listener);
    if (this.current) listener(cloneSnapshot(this.current));
    return () => { this.listeners.delete(listener); };
  }

  getSnapshot(): ParallelRunSnapshot | null {
    return this.current ? cloneSnapshot(this.current) : null;
  }

  stopAll(): void {
    this.stopRequested = true;
    for (const controller of this.controllers.values()) controller.abort();
    if (this.current && this.current.status === 'running') {
      for (const run of this.current.runs) {
        if (run.status === 'queued') run.status = 'cancelled';
      }
      this.emit('stopped', 'Stopped all coding agents.');
    }
  }

  async start(jobs: readonly ParallelCodingJob[], options: ParallelRunOptions = {}): Promise<ParallelRunSnapshot> {
    if (this.active) throw new Error('A parallel coding run is already running.');
    validateJobs(jobs, this.maxJobs);
    if (this.policy) {
      const decision = evaluatePolicy(this.policy, { kind: 'tool', id: 'coding-parallel', approved: options.approved === true });
      if (!decision.allowed) throw new Error(decision.reason);
    }
    const snapshot: ParallelRunSnapshot = {
      id: `parallel-${Date.now()}-${++runCounter}`,
      status: options.approved === true ? 'running' : 'requires_approval',
      targetBranch: this.targetBranch,
      maxConcurrent: Math.min(this.maxConcurrent, jobs.length),
      runs: jobs.map((job) => ({ job: { ...job }, status: 'queued', attempts: 0, changedFiles: [] })),
      events: [],
    };
    this.current = snapshot;
    if (options.approved !== true) {
      this.emit('approval-required', 'Approve the parallel coding run before any worktree or agent starts.');
      return cloneSnapshot(snapshot);
    }
    this.active = true;
    this.stopRequested = false;
    this.controllers.clear();
    try {
      try {
        await this.worktrees.validateRepo();
      } catch (error) {
        const reason = safeMessage(error, 'The Git repository could not be opened.');
        for (const run of snapshot.runs) { run.status = 'failed'; run.error = reason; }
        snapshot.status = 'completed_with_failures';
        this.emit('run-failed', reason);
        this.publish();
        return cloneSnapshot(snapshot);
      }
      this.emit('run-started', `${jobs.length} coding jobs queued with at most ${snapshot.maxConcurrent} running.`);
      let next = 0;
      const worker = async () => {
        while (!this.stopRequested) {
          const index = next;
          next += 1;
          if (index >= snapshot.runs.length) return;
          await this.executeJob(snapshot.runs[index]);
        }
      };
      await Promise.all(Array.from({ length: snapshot.maxConcurrent }, () => worker()));
      for (const run of snapshot.runs) {
        if (run.status === 'queued') run.status = 'cancelled';
        if (run.status === 'running' || run.status === 'retrying') run.status = 'stopped';
      }
      if (!this.stopRequested) await this.mergeFinished(snapshot);
      snapshot.status = this.stopRequested ? 'stopped'
        : snapshot.runs.every((run) => run.status === 'merged') ? 'completed' : 'completed_with_failures';
      this.emit('finished', `Run finished: ${snapshot.status}.`);
      this.publish();
      return cloneSnapshot(snapshot);
    } finally {
      this.active = false;
      this.controllers.clear();
    }
  }

  private async executeJob(run: ParallelJobRun): Promise<void> {
    if (this.stopRequested) { run.status = 'cancelled'; return; }
    let branch: string;
    let worktreePath: string;
    try {
      const plan = this.worktrees.plan(run.job.title, 'feat', safeWorktreeSlug(run.job.id, 16));
      branch = plan.branch;
      worktreePath = plan.path;
      run.branch = branch;
      run.worktreePath = worktreePath;
      const created = await this.worktrees.create({
        title: run.job.title, kind: 'feat', suffix: safeWorktreeSlug(run.job.id, 16),
        baseRef: this.targetBranch, approved: true,
      });
      if (!created.created) throw new Error('The worktree could not be created.');
    } catch (error) {
      run.status = 'failed';
      run.error = safeMessage(error, 'Could not create the worktree.');
      this.emit('job-failed', run.error, run.job.id);
      return;
    }
    const controller = new AbortController();
    this.controllers.set(run.job.id, controller);
    run.status = 'running';
    this.emit('job-started', `${run.job.title} started on ${branch}.`, run.job.id);
    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      run.attempts = attempt + 1;
      if (this.stopRequested || controller.signal.aborted) { run.status = 'stopped'; this.emit('job-stopped', 'Stopped.', run.job.id); return; }
      try {
        const result = await this.executor.run(run.job, {
          branch, worktreePath, signal: controller.signal,
          report: (message: string) => this.emit('job-progress', boundText(message, 200).text, run.job.id),
        });
        const diff = boundText(result.diff ?? '', this.maxDiffChars);
        run.diff = diff.text;
        run.diffTruncated = diff.truncated;
        run.changedFiles = (result.changedFiles ?? []).slice(0, 200).map((file) => boundText(file, 240).text);
        run.summary = result.summary ? boundText(result.summary, 2000).text : undefined;
        run.status = 'done';
        run.error = undefined;
        this.emit('job-done', `${run.job.title} finished.`, run.job.id);
        return;
      } catch (error) {
        if (this.stopRequested || controller.signal.aborted || stopError(error)) {
          run.status = 'stopped';
          run.error = 'Stopped.';
          this.emit('job-stopped', 'Stopped.', run.job.id);
          return;
        }
        if (attempt < this.maxRetries) {
          run.status = 'retrying';
          try {
            await this.worktrees.resetWorktree(worktreePath);
          } catch (resetError) {
            run.status = 'failed';
            run.error = `The agent failed and the worktree could not be reset: ${safeMessage(resetError)}`;
            this.emit('job-failed', run.error, run.job.id);
            return;
          }
          this.emit('job-retry', `Attempt ${attempt + 1} failed; retrying: ${safeMessage(error)}`, run.job.id);
          continue;
        }
        run.status = 'failed';
        run.error = safeMessage(error, 'The coding agent failed.');
        this.emit('job-failed', run.error, run.job.id);
      }
    }
    this.publish();
  }

  private async mergeFinished(snapshot: ParallelRunSnapshot): Promise<void> {
    const root = this.worktrees.root;
    for (const run of snapshot.runs) {
      if (run.status !== 'done') continue;
      if (this.stopRequested) { run.status = 'stopped'; run.error = 'Stopped before merge.'; this.emit('job-stopped', 'Stopped before merge.', run.job.id); continue; }
      await this.mergeOne(run, root);
    }
    this.publish();
  }

  private async mergeOne(run: ParallelJobRun, root: string): Promise<void> {
    const branch = run.branch ?? '';
    const controller = new AbortController();
    this.controllers.set(run.job.id, controller);
    this.emit('merge-started', `Merging ${branch} into ${this.targetBranch}.`, run.job.id);
    try {
      const merged = await this.executor.merge({ sourceBranch: branch, targetBranch: this.targetBranch, worktreePath: root, job: run.job, signal: controller.signal });
      if (merged.conflicts?.length) {
        run.status = 'conflict';
        run.mergeConflicts = merged.conflicts.slice(0, 100).map((line) => boundText(line, 240).text);
        run.error = `Merge conflict: ${run.mergeConflicts.join(', ')}`;
        this.emit('merge-conflict', run.error, run.job.id);
        return;
      }
      if (this.executor.runTests) {
        const tests = await this.executor.runTests({ branch: this.targetBranch, worktreePath: root, job: run.job, signal: controller.signal });
        run.tests = { passed: tests.passed, ...(tests.output ? { output: boundText(tests.output, 2000).text } : {}) };
        if (!tests.passed) {
          run.status = 'tests_failed';
          run.error = 'Tests failed after merge; rolling back.';
          this.emit('tests-failed', run.error, run.job.id);
          try {
            await this.executor.rollback({ sourceBranch: branch, targetBranch: this.targetBranch, worktreePath: root, job: run.job, reason: 'Tests failed after merge.' });
            this.emit('rollback', `Rolled back ${branch}.`, run.job.id);
          } catch (rollbackError) {
            run.error = `Tests failed after merge and rollback failed: ${safeMessage(rollbackError)}`;
            this.emit('rollback-failed', run.error, run.job.id);
          }
          return;
        }
      }
      run.status = 'merged';
      run.error = undefined;
      this.emit('merged', `${run.job.title} merged.`, run.job.id);
    } catch (error) {
      run.status = 'failed';
      run.error = safeMessage(error, 'The merge failed.');
      this.emit('job-failed', run.error, run.job.id);
    } finally {
      this.publish();
    }
  }

  private emit(type: string, message: string, jobId?: string): void {
    if (!this.current) return;
    this.current.events.push({ at: Date.now(), type, message: boundText(message, 240).text, ...(jobId ? { jobId } : {}) });
    if (this.current.events.length > MAX_EVENTS) this.current.events.splice(0, this.current.events.length - MAX_EVENTS);
    this.publish();
  }

  private publish(): void {
    if (!this.current) return;
    const copy = cloneSnapshot(this.current);
    for (const listener of this.listeners) {
      try { listener(copy); } catch { /* a viewer must not stop the run */ }
    }
  }
}
