/** Parallel coding queue: approval, worker limits, retries, failure isolation, merge conflicts, rollback and stop-all. */
import { ParallelCodingCoordinator, type CodingExecutionResult, type CodingExecutor, type ExecutionContext, type MergeInput, type ParallelCodingJob, type RollbackInput, type TestInput } from '../../../src/coding/parity/parallelCoding';
import type { WorktreeManager } from '../../../src/coding/parity/worktrees';
import { EMPTY_ADMIN_POLICY } from '../../../src/admin/policy';

function setup(options: { maxConcurrent?: number; maxRetries?: number; maxWorkers?: number; maxJobs?: number; maxDiffChars?: number; createFailIds?: string[]; policy?: typeof EMPTY_ADMIN_POLICY } = {}) {
  const plan = (title: string, _kind?: string, suffix = '') => ({ branch: `atlas/feat/${suffix}`, path: `/repo/wt/${suffix}`, command: [] as string[] });
  const worktrees = {
    root: '/repo',
    validateRepo: jest.fn(async () => '/repo'),
    plan: jest.fn((title: string, kind: string, suffix: string) => plan(title, kind, suffix)),
    create: jest.fn(async (input: { title: string; suffix?: string }) => {
      if (options.createFailIds?.includes(input.suffix ?? '')) throw new Error('worktree add failed');
      return { created: true, dryRun: false, plan: plan(input.title, 'feat', input.suffix) };
    }),
    resetWorktree: jest.fn(async () => undefined),
  };
  const executor = {
    run: jest.fn(async (_job: ParallelCodingJob, _context: ExecutionContext): Promise<CodingExecutionResult> => ({ diff: '+change', changedFiles: ['a.ts'], summary: 'done' })),
    merge: jest.fn(async (_input: MergeInput) => ({ conflicts: [] as string[] })),
    rollback: jest.fn(async (_input: RollbackInput) => undefined),
    runTests: jest.fn(async (_input: TestInput) => ({ passed: true } as { passed: boolean; output?: string })),
  };
  const coordinator = new ParallelCodingCoordinator(worktrees as unknown as WorktreeManager, executor as unknown as CodingExecutor, options);
  return { coordinator, worktrees, executor };
}

const jobs: ParallelCodingJob[] = [
  { id: 'job-1', title: 'Task one' },
  { id: 'job-2', title: 'Task two' },
];
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
async function until(check: () => boolean) {
  for (let i = 0; i < 100 && !check(); i += 1) await tick();
}

it('needs approval and validates jobs before any worktree or agent starts', async () => {
  const { coordinator, worktrees, executor } = setup();
  const waiting = await coordinator.start(jobs);
  expect(waiting.status).toBe('requires_approval');
  expect(waiting.runs.every((run) => run.status === 'queued')).toBe(true);
  expect(worktrees.validateRepo).not.toHaveBeenCalled();
  expect(executor.run).not.toHaveBeenCalled();

  await expect(coordinator.start([{ id: 'bad id!', title: 'x' }], { approved: true })).rejects.toThrow(/safe id/);
  await expect(coordinator.start([{ id: 'a', title: 'x' }, { id: 'a', title: 'y' }], { approved: true })).rejects.toThrow(/Duplicate/);
  const tooMany = setup({ maxJobs: 1 });
  await expect(tooMany.coordinator.start(jobs, { approved: true })).rejects.toThrow(/At most 1/);
  await expect(coordinator.start([{ id: 'a', title: '   ' }], { approved: true })).rejects.toThrow(/title/);
});

it('fails every queued job cleanly when the workspace is not a Git repository', async () => {
  const { coordinator, worktrees, executor } = setup();
  worktrees.validateRepo.mockRejectedValueOnce(new Error('not a repo'));
  const run = await coordinator.start(jobs, { approved: true });
  expect(run.status).toBe('completed_with_failures');
  expect(run.runs.every((item) => item.status === 'failed' && item.error === 'not a repo')).toBe(true);
  expect(run.events.some((event) => event.type === 'run-failed')).toBe(true);
  expect(executor.run).not.toHaveBeenCalled();
  expect(coordinator.getSnapshot()?.status).toBe('completed_with_failures');
});

it('limits concurrency, runs isolated worktrees, collects diffs and merges successful jobs', async () => {
  const { coordinator, worktrees, executor } = setup({ maxConcurrent: 2, maxRetries: 0 });
  let active = 0;
  let peak = 0;
  executor.run.mockImplementation(async (job) => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, 8));
    active -= 1;
    return { diff: `+${job.id}`, changedFiles: [`${job.id}.ts`], summary: job.title };
  });
  const run = await coordinator.start([...jobs, { id: 'job-3', title: 'Task three' }], { approved: true });
  expect(peak).toBe(2);
  expect(run.maxConcurrent).toBe(2);
  expect(run.status).toBe('completed');
  expect(run.runs.map((item) => [item.job.id, item.status, item.branch, item.worktreePath])).toEqual([
    ['job-1', 'merged', 'atlas/feat/job-1', '/repo/wt/job-1'],
    ['job-2', 'merged', 'atlas/feat/job-2', '/repo/wt/job-2'],
    ['job-3', 'merged', 'atlas/feat/job-3', '/repo/wt/job-3'],
  ]);
  expect(executor.merge).toHaveBeenCalledTimes(3);
  expect(executor.runTests).toHaveBeenCalledTimes(3);
  expect(worktrees.create).toHaveBeenCalledWith(expect.objectContaining({ approved: true, baseRef: 'main', suffix: 'job-1' }));
  expect(run.runs[0].changedFiles).toEqual(['job-1.ts']);
  expect(run.runs[0].diff).toBe('+job-1');
  expect(run.events.some((event) => event.type === 'run-started')).toBe(true);
  expect(run.events.some((event) => event.type === 'merged')).toBe(true);
});

it('retries a failed agent only after resetting its worktree and isolates failures', async () => {
  const { coordinator, executor, worktrees } = setup({ maxConcurrent: 2, maxRetries: 1 });
  executor.run.mockImplementation(async (job) => {
    if (job.id === 'job-1') throw new Error('agent crashed');
    return { diff: '+ok', changedFiles: ['ok.ts'] };
  });
  const run = await coordinator.start(jobs, { approved: true });
  expect(run.status).toBe('completed_with_failures');
  const first = run.runs[0];
  expect(first.status).toBe('failed');
  expect(first.attempts).toBe(2);
  expect(first.error).toContain('agent crashed');
  expect(worktrees.resetWorktree).toHaveBeenCalledWith('/repo/wt/job-1');
  expect(run.runs[1].status).toBe('merged');
  expect(executor.merge).toHaveBeenCalledTimes(1);
  expect(run.events.filter((event) => event.type === 'job-retry')).toHaveLength(1);
});

it('does not retry on a dirty worktree when reset fails and applies policy blocks', async () => {
  const { coordinator, executor, worktrees } = setup({ maxRetries: 2 });
  worktrees.resetWorktree.mockRejectedValueOnce(new Error('worktree is dirty'));
  executor.run.mockRejectedValue(new Error('agent crashed'));
  const run = await coordinator.start([jobs[0]], { approved: true });
  expect(run.runs[0]).toMatchObject({ status: 'failed', attempts: 1 });
  expect(run.runs[0].error).toContain('could not be reset');
  expect(executor.run).toHaveBeenCalledTimes(1);

  const blocked = setup({ policy: { ...EMPTY_ADMIN_POLICY, blockedTools: ['coding-parallel'] } });
  await expect(blocked.coordinator.start(jobs, { approved: true })).rejects.toThrow(/blocked by policy/);
  expect(blocked.executor.run).not.toHaveBeenCalled();
});

it('fails one job safely when worktree creation fails', async () => {
  const { coordinator, executor } = setup({ createFailIds: ['job-1'] });
  const run = await coordinator.start(jobs, { approved: true });
  expect(run.runs[0]).toMatchObject({ status: 'failed', attempts: 0, error: expect.stringContaining('worktree add failed') });
  expect(run.runs[1].status).toBe('merged');
  expect(executor.run).toHaveBeenCalledTimes(1);
});

it('detects merge conflicts, blocks merge on failed tests and rolls back', async () => {
  const conflict = setup();
  conflict.executor.merge.mockImplementation(async ({ job }) => ({ conflicts: job.id === 'job-1' ? ['src/a.ts'] : [] }));
  const conflicted = await conflict.coordinator.start(jobs, { approved: true });
  expect(conflicted.runs[0]).toMatchObject({ status: 'conflict', mergeConflicts: ['src/a.ts'] });
  expect(conflicted.runs[1].status).toBe('merged');
  expect(conflict.executor.runTests).toHaveBeenCalledTimes(1);

  const failing = setup();
  failing.executor.runTests.mockImplementation(async ({ job }) => ({ passed: job.id !== 'job-1', output: '1 failed' }));
  const failed = await failing.coordinator.start(jobs, { approved: true });
  expect(failed.runs[0].status).toBe('tests_failed');
  expect(failed.runs[0].tests).toEqual({ passed: false, output: '1 failed' });
  expect(failing.executor.rollback).toHaveBeenCalledWith(expect.objectContaining({ sourceBranch: 'atlas/feat/job-1', reason: 'Tests failed after merge.' }));
  expect(failed.runs[1].status).toBe('merged');
  expect(failed.events.some((event) => event.type === 'rollback')).toBe(true);
});

it('reports rollback failures without claiming the job succeeded', async () => {
  const { coordinator, executor } = setup({ maxRetries: 0 });
  executor.runTests.mockResolvedValue({ passed: false });
  executor.rollback.mockRejectedValue(new Error('reset failed'));
  const run = await coordinator.start([jobs[0]], { approved: true });
  expect(run.runs[0].status).toBe('tests_failed');
  expect(run.runs[0].error).toContain('rollback failed');
  expect(run.status).toBe('completed_with_failures');
});

it('stops all running and queued agents and does not merge them', async () => {
  const { coordinator, executor } = setup({ maxConcurrent: 1, maxRetries: 2 });
  executor.run.mockImplementation((_job, context) => new Promise((_resolve, reject) => {
    context.signal.addEventListener('abort', () => {
      const error = new Error('Aborted');
      error.name = 'AbortError';
      reject(error);
    });
  }));
  const starting = coordinator.start([...jobs, { id: 'job-3', title: 'Task three' }], { approved: true });
  await until(() => executor.run.mock.calls.length === 1);
  expect(coordinator.getSnapshot()?.status).toBe('running');
  coordinator.stopAll();
  const run = await starting;
  expect(run.status).toBe('stopped');
  expect(run.runs[0].status).toBe('stopped');
  expect(run.runs.slice(1).every((item) => item.status === 'cancelled')).toBe(true);
  expect(executor.merge).not.toHaveBeenCalled();
  expect(run.events.some((event) => event.type === 'stopped')).toBe(true);
});

it('bounds diffs and refuses overlapping runs', async () => {
  const { coordinator, executor } = setup({ maxDiffChars: 500 });
  executor.run.mockResolvedValue({ diff: `+${'x'.repeat(2_000)}`, changedFiles: ['a.ts'] });
  const first = await coordinator.start([jobs[0]], { approved: true });
  expect(first.runs[0].diffTruncated).toBe(true);
  expect(first.runs[0].diff?.length).toBeLessThan(560);

  let release: (() => void) | null = null;
  executor.run.mockImplementation(() => new Promise((resolve) => { release = () => resolve({ diff: '+ok' }); }));
  const active = coordinator.start([jobs[0]], { approved: true });
  await until(() => release !== null);
  await expect(coordinator.start([jobs[1]], { approved: true })).rejects.toThrow(/already running/);
  (release as unknown as () => void)();
  await active;
});
