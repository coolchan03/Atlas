/** End-to-end coding parity flow: real worktree manager + parallel coordinator, review summary, CI gate and security gate. */
import { ParallelCodingCoordinator, type CodingExecutor } from '../../../src/coding/parity/parallelCoding';
import { WorktreeManager, type GitRunner } from '../../../src/coding/parity/worktrees';
import { buildReviewSummary } from '../../../src/coding/parity/prReview';
import { dispatchGitHubWorkflow } from '../../../src/coding/parity/ciTriggers';
import { runSecurityGate } from '../../../src/coding/parity/securityChecks';
import { RemoteHostRegistry, RemoteRunner } from '../../../src/coding/parity/remoteRunner';
import type { CommandResult, HttpClient } from '../../../src/coding/parity/types';

function ok(stdout = ''): CommandResult { return { code: 0, stdout, stderr: '' }; }

function makeGit() {
  const worktrees = [{ path: '/repo', head: 'aaa', branch: 'refs/heads/main', detached: false, bare: false }];
  const runner: GitRunner = {
    run: jest.fn(async (args: string[]) => {
      if (args[0] === 'rev-parse') return ok('/repo\n');
      if (args[0] === 'show-ref') return { code: 1, stdout: '', stderr: '' };
      if (args[0] === 'worktree' && args[1] === 'list') {
        return ok(worktrees.map((item) => `worktree ${item.path}\nHEAD ${item.head}\nbranch ${item.branch}\n`).join('\n'));
      }
      if (args[0] === 'worktree' && args[1] === 'add') {
        const branch = args[args.indexOf('-b') + 1];
        worktrees.push({ path: args[4], head: 'bbb', branch: `refs/heads/${branch}`, detached: false, bare: false });
        return ok();
      }
      return ok();
    }),
  };
  return runner;
}

it('runs parallel coding agents on real worktrees, reviews the result, gates the merge and triggers approved CI', async () => {
  const git = makeGit();
  const manager = new WorktreeManager(git, '/repo');
  const executor: CodingExecutor = {
    run: async (job) => job.id === 'good'
      ? { diff: '+export const feature = true;', changedFiles: ['src/feature.ts'], summary: 'safe change' }
      : { diff: '+const key = "AKIAIOSFODNN7EXAMPLE"; const bad = eval(input);', changedFiles: ['src/bad.ts'], summary: 'risky change' },
    merge: async () => ({ conflicts: [] }),
    rollback: async () => undefined,
    runTests: async () => ({ passed: true }),
  };
  const coordinator = new ParallelCodingCoordinator(manager, executor, { maxConcurrent: 2, maxRetries: 0 });
  const snapshot = await coordinator.start([
    { id: 'good', title: 'Safe feature' },
    { id: 'risky', title: 'Risky update' },
  ], { approved: true });
  expect(snapshot.status).toBe('completed');
  expect(snapshot.runs.every((run) => run.status === 'merged')).toBe(true);
  const listed = await manager.list();
  expect(listed.some((item) => item.branch === 'atlas/feat/safe-feature-good')).toBe(true);
  expect(listed.some((item) => item.branch === 'atlas/feat/risky-update-risky')).toBe(true);

  const review = buildReviewSummary({
    title: 'Parallel coding result',
    files: snapshot.runs.map((run) => ({ filename: `${run.job.id}.diff`, additions: 1, deletions: 0, patch: run.diff })),
  });
  expect(review.risk).toBe('high');
  expect(review.summary).not.toContain('AKIAIOSFODNN7EXAMPLE');

  const goodGate = runSecurityGate({ files: [{ path: 'src/feature.ts', content: snapshot.runs[0].diff ?? '' }] });
  expect(goodGate.passed).toBe(true);
  const blockedGate = runSecurityGate({ files: [{ path: 'src/bad.ts', content: snapshot.runs[1].diff ?? '' }] });
  expect(blockedGate.passed).toBe(false);
  expect(blockedGate.blockedReasons.length).toBeGreaterThan(0);

  const httpCalls: Array<{ method: string; url: string }> = [];
  const http: HttpClient = {
    request: jest.fn(async (method, url) => {
      httpCalls.push({ method, url });
      return { ok: true, status: 204, text: '' };
    }),
  };
  const preview = await dispatchGitHubWorkflow({ owner: 'acme', repo: 'app', workflow: 'ci.yml', ref: 'main', http });
  expect(preview.dispatched).toBe(false);
  expect(httpCalls).toEqual([]);
  await dispatchGitHubWorkflow({ owner: 'acme', repo: 'app', workflow: 'ci.yml', ref: 'main', http, approved: true });
  expect(httpCalls).toHaveLength(1);

  const transportRun = jest.fn(async () => ok('tests passed'));
  const remote = new RemoteRunner(new RemoteHostRegistry([{ id: 'dev', host: 'dev.example.com', user: 'sam', allowedCommands: ['npm'] }]), { run: transportRun });
  const waiting = await remote.run({ hostId: 'dev', argv: ['npm', 'test'] });
  expect(waiting.requiresApproval).toBe(true);
  expect(transportRun).not.toHaveBeenCalled();
  const ran = await remote.run({ hostId: 'dev', argv: ['npm', 'test'], approved: true });
  expect(ran).toMatchObject({ executed: true, stdout: 'tests passed' });
});
