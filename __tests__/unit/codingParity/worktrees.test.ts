/** Worktree manager safety: safe names, argv git, dry-run/approval, dirty checks and cleanup. */
import { WorktreeManager, parsePorcelain, safeWorktreeSlug, worktreeSummary, type GitRunner } from '../../../src/coding/parity/worktrees';
import type { CommandResult } from '../../../src/coding/parity/types';

function ok(stdout = ''): CommandResult { return { code: 0, stdout, stderr: '' }; }
function fail(stderr = 'git failed'): CommandResult { return { code: 1, stdout: '', stderr }; }

function git(options: { repo?: boolean; branchExists?: boolean; dirtyPaths?: string[]; createFail?: boolean; removeFail?: boolean; genericRoot?: string; userWorktree?: boolean } = {}) {
  const calls: string[][] = [];
  const worktrees = [
    { path: '/repo', head: 'aaa', branch: 'refs/heads/main', detached: false, bare: false },
    { path: '/repo/.atlas/worktrees/task-1', head: 'bbb', branch: 'refs/heads/atlas/feat/task-1', detached: false, bare: false },
    ...(options.userWorktree ? [{ path: '/repo/user-worktree', head: 'ddd', branch: 'refs/heads/feature/user-task', detached: false, bare: false }] : []),
  ];
  const runner: GitRunner = {
    run: jest.fn(async (args: string[]) => {
      calls.push(args);
      if (args[0] === 'rev-parse') return options.repo === false ? fail('not a repo') : ok(`${options.genericRoot ?? '/repo'}\n`);
      if (args[0] === 'show-ref') return { code: options.branchExists ? 0 : 1, stdout: '', stderr: '' };
      if (args[0] === 'worktree' && args[1] === 'list') {
        return ok(worktrees.map((item) => {
          const branchLine = item.branch ? `branch ${item.branch}` : 'detached';
          const bareLine = item.bare ? 'bare\n' : '';
          return `worktree ${item.path}\nHEAD ${item.head}\n${branchLine}\n${bareLine}`;
        }).join('\n'));
      }
      if (args[0] === 'worktree' && args[1] === 'add') {
        if (options.createFail) return fail('worktree add failed');
        const branchIndex = args.indexOf('-b');
        const path = args[args.length - (args.length > 5 ? 1 : 0) - 1];
        const branch = args[branchIndex + 1];
        worktrees.push({ path, head: 'ccc', branch: `refs/heads/${branch}`, detached: false, bare: false });
        return ok();
      }
      if (args[0] === 'worktree' && args[1] === 'remove') {
        if (options.removeFail) return fail('remove failed');
        const target = args[args.length - 1];
        const index = worktrees.findIndex((item) => item.path === target);
        if (index > 0) worktrees.splice(index, 1);
        return ok();
      }
      if (args[0] === '-C' && args[2] === 'status') {
        return ok((options.dirtyPaths ?? []).map((path) => ` M ${path}`).join('\n'));
      }
      if (args[0] === '-C' && (args[2] === 'reset' || args[2] === 'clean')) return ok();
      return fail(`unexpected ${args.join(' ')}`);
    }),
  };
  return { runner, calls, worktrees };
}

it('makes safe branch and path names and rejects bad kinds or names', async () => {
  expect(safeWorktreeSlug('Add OAuth Login!  ')).toBe('add-oauth-login');
  expect(() => safeWorktreeSlug('***')).toThrow();
  const { runner } = git();
  const manager = new WorktreeManager(runner, '/repo');
  expect(() => manager.plan('Fix ../ login', 'fix', 'Job 1')).toThrow(/Validate the Git repository/);
  await manager.validateRepo();
  const plan = manager.plan('Fix ../ login', 'fix', 'Job 1');
  expect(plan.branch).toBe('atlas/fix/fix-login-job-1');
  expect(plan.path).toBe('/repo/.atlas/worktrees/fix-login-job-1');
  expect(plan.command).toEqual(['git', 'worktree', 'add', '-b', plan.branch, plan.path]);
  expect(() => manager.plan('title', 'nope' as any)).toThrow();
  expect(() => new WorktreeManager(runner, '/repo', { baseDir: '../escape' })).toThrow();
  expect(manager.previewCreate({ title: 'Task', suffix: '1', baseRef: 'main' })).toContain('worktree add -b atlas/feat/task-1');
});

it('uses the validated repository root for previews and actual creation when started in a subfolder', async () => {
  const { runner, calls } = git({ genericRoot: '/repo' });
  const manager = new WorktreeManager(runner, '/repo/packages/app');
  await manager.validateRepo();
  const preview = manager.previewCreate({ title: 'Subfolder task', suffix: 'x', baseRef: 'main' });
  expect(preview).toContain('/repo/.atlas/worktrees/subfolder-task-x');
  const created = await manager.create({ title: 'Subfolder task', suffix: 'x', baseRef: 'main', approved: true });
  expect(created.plan.path).toBe('/repo/.atlas/worktrees/subfolder-task-x');
  expect(calls).toContainEqual(['worktree', 'add', '-b', 'atlas/feat/subfolder-task-x', '/repo/.atlas/worktrees/subfolder-task-x', 'main']);
});

it('validates the repo and requires approval for create, with a truthful dry-run', async () => {
  const { runner, calls } = git();
  const manager = new WorktreeManager(runner, '/repo');
  const unapproved = await manager.create({ title: 'Task one' });
  expect(unapproved).toMatchObject({ created: false, requiresApproval: true, dryRun: true });
  expect(calls.every((args) => args[0] !== 'worktree')).toBe(true);
  const dry = await manager.create({ title: 'Task one', approved: true, dryRun: true });
  expect(dry).toMatchObject({ created: false, dryRun: true });
  expect(calls.some((args) => args[1] === 'add')).toBe(false);

  const created = await manager.create({ title: 'Task one', approved: true, baseRef: 'main' });
  expect(created).toMatchObject({ created: true, dryRun: false, plan: { branch: 'atlas/feat/task-one' } });
  expect(calls).toContainEqual(['worktree', 'add', '-b', 'atlas/feat/task-one', '/repo/.atlas/worktrees/task-one', 'main']);
  expect(() => manager.previewCreate({ title: 'Task', baseRef: '-oops' })).toThrow();
});

it('reports already existing branches and safe git failures', async () => {
  const existing = git({ branchExists: true });
  await expect(new WorktreeManager(existing.runner, '/repo').create({ title: 'Task', approved: true })).rejects.toThrow(/already exists/);
  const failing = git({ createFail: true });
  await expect(new WorktreeManager(failing.runner, '/repo').create({ title: 'Task', approved: true })).rejects.toThrow(/Could not create the worktree/);
  const notRepo = git({ repo: false });
  await expect(new WorktreeManager(notRepo.runner, '/repo').validateRepo()).rejects.toThrow(/not a Git repository/);
});

it('lists and inspects worktrees, parsing detach and main entries', async () => {
  const { runner } = git({ dirtyPaths: ['src/a.ts'] });
  const manager = new WorktreeManager(runner, '/repo');
  const list = await manager.list();
  expect(list.map((item) => [item.path, item.branch, item.isMain])).toEqual([
    ['/repo', 'main', true],
    ['/repo/.atlas/worktrees/task-1', 'atlas/feat/task-1', false],
  ]);
  expect(await manager.status('/repo/.atlas/worktrees/task-1')).toEqual({ clean: false, changes: ['M src/a.ts'] });
  const parsed = parsePorcelain('worktree /x\nHEAD abc\ndetached\n', '/x');
  expect(parsed[0]).toMatchObject({ detached: true, isMain: true });
  expect(worktreeSummary(parsed[0])).toContain('detached');
  await expect(manager.status('/outside')).rejects.toThrow(/outside/);
  expect(await manager.list()).toHaveLength(2);
});

it('refuses unsafe removals and never discards uncommitted work even with force', async () => {
  const { runner, calls } = git({ dirtyPaths: ['src/a.ts'] });
  const manager = new WorktreeManager(runner, '/repo');
  await expect(manager.remove('/repo', { approved: true })).rejects.toThrow(/main workspace/);
  await expect(manager.remove('/other/outside', { approved: true })).rejects.toThrow(/outside/);
  await expect(manager.remove('/repo/.atlas/worktrees/unknown', { approved: true })).rejects.toThrow(/not a known worktree/);
  expect(await manager.remove('/repo/.atlas/worktrees/task-1')).toEqual({ removed: false, requiresApproval: true, path: '/repo/.atlas/worktrees/task-1' });
  const dirty = await manager.remove('/repo/.atlas/worktrees/task-1', { approved: true });
  expect(dirty).toMatchObject({ removed: false, reason: /uncommitted changes/ });
  const forced = await manager.remove('/repo/.atlas/worktrees/task-1', { approved: true, force: true });
  expect(forced).toMatchObject({ removed: false, reason: /uncommitted changes/ });
  expect(calls.some((args) => args[1] === 'remove')).toBe(false);
  const clean = git();
  const cleanManager = new WorktreeManager(clean.runner, '/repo');
  expect(await cleanManager.remove('/repo/.atlas/worktrees/task-1', { approved: true })).toMatchObject({ removed: true });
  expect(clean.calls.some((args) => args[1] === 'remove' && args.includes('--force'))).toBe(false);
});

it('cleans only clean Atlas-managed worktrees and requires approval first', async () => {
  const { runner } = git({ dirtyPaths: ['src/a.ts'] });
  const manager = new WorktreeManager(runner, '/repo');
  expect(await manager.cleanup()).toMatchObject({ requiresApproval: true, removed: [] });
  const skipped = await manager.cleanup({ approved: true });
  expect(skipped.removed).toEqual([]);
  expect(skipped.skipped[0].reason).toMatch(/uncommitted/);
  const forced = await manager.cleanup({ approved: true, force: true });
  expect(forced.removed).toEqual([]);
  expect(forced.skipped[0].reason).toMatch(/uncommitted/);

  const mixed = git({ userWorktree: true });
  const mixedManager = new WorktreeManager(mixed.runner, '/repo');
  const cleaned = await mixedManager.cleanup({ approved: true });
  expect(cleaned.removed).toEqual(['/repo/.atlas/worktrees/task-1']);
  expect(cleaned.skipped).toContainEqual({ path: '/repo/user-worktree', reason: 'Not an Atlas-managed worktree.' });
  expect(mixed.calls.some((args) => args[1] === 'remove' && args.includes('/repo/user-worktree'))).toBe(false);
  await expect(mixedManager.remove('/repo/user-worktree', { approved: true })).rejects.toThrow(/did not create/);
});

it('resets only Atlas-managed worktrees with hard reset and clean', async () => {
  const { runner, calls } = git({ dirtyPaths: ['src/a.ts'] });
  const manager = new WorktreeManager(runner, '/repo');
  await manager.resetWorktree('/repo/.atlas/worktrees/task-1');
  expect(calls).toEqual(expect.arrayContaining([
    ['-C', '/repo/.atlas/worktrees/task-1', 'reset', '--hard', 'HEAD'],
    ['-C', '/repo/.atlas/worktrees/task-1', 'clean', '-fd'],
  ]));
  await expect(manager.resetWorktree('/repo')).rejects.toThrow(/known worktree/);
});
