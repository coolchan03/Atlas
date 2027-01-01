/** CLI/IDE bridge: path checks, diff previews, approval gates, argv command safety and transport wiring. */
import { createBridgeDispatcher, normalizeRelativePath, resolveWorkspacePath, type BridgeApprovalRequest, type BridgeFileSystem, type BridgeTransport } from '../../../src/coding/parity/bridge';
import type { CommandRunner } from '../../../src/coding/parity/types';
import { EMPTY_ADMIN_POLICY } from '../../../src/admin/policy';

function missing(): Error {
  return Object.assign(new Error('ENOENT: no such file'), { code: 'ENOENT' });
}

function fakeFiles(initial: Record<string, string> = {}, realpaths: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const existingDirs = new Set(['/repo', '/repo/src']);
  const files: BridgeFileSystem = {
    readText: jest.fn(async (path: string) => {
      if (!data.has(path)) throw missing();
      return data.get(path) as string;
    }),
    writeText: jest.fn(async (path: string, content: string) => { data.set(path, content); }),
    realpath: jest.fn(async (path: string) => {
      if (realpaths[path]) return realpaths[path];
      if (data.has(path) || existingDirs.has(path)) return path;
      if (path.includes('/')) {
        const parent = path.slice(0, path.lastIndexOf('/'));
        if (data.has(parent) || existingDirs.has(parent)) return path;
      }
      throw missing();
    }),
  };
  return { data, files };
}

function setup(options: {
  stdout?: string; files?: Record<string, string>; allowlist?: string[]; realpaths?: Record<string, string>;
  approve?: ((request: BridgeApprovalRequest) => boolean | Promise<boolean>) | null; policy?: typeof EMPTY_ADMIN_POLICY;
} = {}) {
  const store = fakeFiles(options.files ?? { '/repo/src/a.ts': 'old line' }, options.realpaths ?? {});
  const runner = { run: jest.fn(async (_command: string, _args: string[], _options?: { cwd?: string; timeoutMs?: number }): Promise<{ code: number; stdout: string; stderr: string; truncated?: boolean }> => ({ code: 0, stdout: options.stdout ?? 'ok', stderr: '' })) };
  const worktrees = { list: jest.fn(async () => [{ path: '/repo/.atlas/worktrees/a', head: 'abc123', branch: 'atlas/feat/a', detached: false, bare: false, isMain: false }]) };
  const approve = options.approve === undefined ? jest.fn(async () => true) : options.approve;
  const dispatcher = createBridgeDispatcher({
    workspaceRoot: '/repo', runner: runner as unknown as CommandRunner, files: store.files, worktrees: worktrees as any,
    ...(options.allowlist ? { commandAllowlist: options.allowlist } : {}),
    ...(approve ? { approve } : {}),
    ...(options.policy ? { policy: options.policy } : {}),
  });
  return { dispatcher, runner, store, worktrees, approve };
}

it('opens the workspace, reads safe files, lists worktrees and reports status', async () => {
  const { dispatcher } = setup();
  const opened = await dispatcher.dispatch({ id: '1', method: 'workspace.open' });
  expect(opened).toMatchObject({ ok: true, result: { workspaceRoot: '/repo', fileWritesNeedApproval: true } });
  expect((opened.result as any).commands).toContain('git');
  await expect(dispatcher.dispatch({ id: '2', method: 'file.read', params: { path: 'src/a.ts' } }))
    .resolves.toMatchObject({ ok: true, result: { path: 'src/a.ts', content: 'old line' } });
  await expect(dispatcher.dispatch({ id: '3', method: 'worktrees.list' })).resolves.toMatchObject({ ok: true, result: { worktrees: [expect.objectContaining({ branch: 'atlas/feat/a' })] } });
  await expect(dispatcher.dispatch({ id: '4', method: 'status' })).resolves.toMatchObject({ ok: true, result: { gitAvailable: true, worktreeCount: 1 } });
});

it('rejects traversal, absolute, drive-letter and malformed paths', async () => {
  for (const bad of ['../secret', '/etc/passwd', 'a/../../b', 'C:\\Windows\\x', 'a//b', './a', '', 'a\u0000b']) {
    expect(() => normalizeRelativePath(bad)).toThrow();
  }
  const { dispatcher, store } = setup();
  for (const bad of ['../secret', '/etc/passwd', 'src\\..\\x']) {
    const res = await dispatcher.dispatch({ id: '1', method: 'file.read', params: { path: bad } });
    expect(res).toMatchObject({ ok: false, code: 'invalid-path' });
  }
  expect(store.files.readText).not.toHaveBeenCalled();
  expect(resolveWorkspacePath('/repo/', 'src/a.ts')).toBe('/repo/src/a.ts');
});

it('previews a write diff and only writes after approval plus an out-of-band callback', async () => {
  const { dispatcher, store, approve } = setup();
  const preview = await dispatcher.dispatch({ id: '1', method: 'file.write', params: { path: 'src/a.ts', content: 'new line' } });
  expect(preview).toMatchObject({ ok: true, result: { applied: false, requiresApproval: true, added: 1, removed: 1 } });
  expect((preview.result as any).diff).toContain('-old line');
  expect((preview.result as any).diff).toContain('+new line');
  expect(store.files.writeText).not.toHaveBeenCalled();
  expect(approve).not.toHaveBeenCalled();

  const applied = await dispatcher.dispatch({ id: '2', method: 'file.write', params: { path: 'src/a.ts', content: 'new line', approved: true } });
  expect(applied).toMatchObject({ ok: true, result: { applied: true } });
  expect(store.files.writeText).toHaveBeenCalledWith('/repo/src/a.ts', 'new line');
  expect(approve).toHaveBeenCalledWith(expect.objectContaining({ id: '2', method: 'file.write', action: 'Write src/a.ts' }));
  const same = await dispatcher.dispatch({ id: '3', method: 'file.write', params: { path: 'src/a.ts', content: 'new line', approved: true } });
  expect((same.result as any).diff).toBe('No changes.');
  await expect(dispatcher.dispatch({ id: '4', method: 'file.write', params: { path: 'src/a.ts', content: 4 } })).resolves.toMatchObject({ ok: false, code: 'bad-request' });
});

it('fails closed when out-of-band approval is missing or denied, or the existing file cannot be read', async () => {
  const noCallback = setup({ approve: null });
  const unavailable = await noCallback.dispatcher.dispatch({ id: '1', method: 'file.write', params: { path: 'src/a.ts', content: 'new', approved: true } });
  expect(unavailable).toMatchObject({ ok: true, result: { applied: false, requiresApproval: true, approvalUnavailable: true } });
  expect(noCallback.store.files.writeText).not.toHaveBeenCalled();
  const noRun = await noCallback.dispatcher.dispatch({ id: '2', method: 'command.run', params: { command: 'git', args: ['status'], approved: true } });
  expect(noRun).toMatchObject({ ok: true, result: { executed: false, requiresApproval: true, approvalUnavailable: true } });
  expect(noCallback.runner.run).not.toHaveBeenCalled();

  const denied = setup({ approve: async () => false });
  const deniedWrite = await denied.dispatcher.dispatch({ id: '3', method: 'file.write', params: { path: 'src/a.ts', content: 'new', approved: true } });
  expect(deniedWrite).toMatchObject({ ok: true, result: { applied: false, requiresApproval: true } });
  expect(denied.store.files.writeText).not.toHaveBeenCalled();
  const throwing = setup({ approve: async () => { throw new Error('approval UI failed'); } });
  const failedApproval = await throwing.dispatcher.dispatch({ id: '4', method: 'tests.run', params: { framework: 'pytest', approved: true } });
  expect(failedApproval).toMatchObject({ ok: true, result: { executed: false, requiresApproval: true } });
  expect(throwing.runner.run).not.toHaveBeenCalled();

  const unreadable = setup();
  (unreadable.store.files.readText as jest.Mock).mockRejectedValueOnce(Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' }));
  const blocked = await unreadable.dispatcher.dispatch({ id: '5', method: 'file.write', params: { path: 'src/a.ts', content: 'new', approved: true } });
  expect(blocked).toMatchObject({ ok: false, code: 'failed' });
  expect(String(blocked.error)).toMatch(/could not be read/);
  expect(unreadable.store.files.writeText).not.toHaveBeenCalled();
});

it('blocks symlink escapes with canonical realpath checks and policy blocks', async () => {
  const symlink = setup({ realpaths: { '/repo/src/link.ts': '/outside/secret.ts' } });
  const read = await symlink.dispatcher.dispatch({ id: '1', method: 'file.read', params: { path: 'src/link.ts' } });
  expect(read).toMatchObject({ ok: false, code: 'invalid-path' });
  expect(symlink.store.files.readText).not.toHaveBeenCalled();
  const write = await symlink.dispatcher.dispatch({ id: '2', method: 'file.write', params: { path: 'src/link.ts', content: 'x', approved: true } });
  expect(write).toMatchObject({ ok: false, code: 'invalid-path' });
  expect(symlink.store.files.writeText).not.toHaveBeenCalled();

  const noRealpath = setup();
  delete noRealpath.store.files.realpath;
  const unavailable = await noRealpath.dispatcher.dispatch({ id: '3', method: 'file.read', params: { path: 'src/a.ts' } });
  expect(unavailable).toMatchObject({ ok: false, code: 'not-allowed' });
  expect(noRealpath.store.files.readText).not.toHaveBeenCalled();

  const blockedPolicy = { ...EMPTY_ADMIN_POLICY, blockedTools: ['coding-bridge:git'] };
  const blocked = setup({ policy: blockedPolicy });
  const denied = await blocked.dispatcher.dispatch({ id: '4', method: 'command.run', params: { command: 'git', args: ['status'], approved: true } });
  expect(denied).toMatchObject({ ok: false, code: 'not-allowed' });
  expect(blocked.runner.run).not.toHaveBeenCalled();
  expect(blocked.approve).not.toHaveBeenCalled();
});

it('gates commands, rejects disallowed programs and line breaks, and bounds output', async () => {
  const { dispatcher, runner } = setup();
  await expect(dispatcher.dispatch({ id: '1', method: 'command.run', params: { command: 'rm', args: ['-rf', '/'] } })).resolves.toMatchObject({ ok: false, code: 'not-allowed' });
  await expect(dispatcher.dispatch({ id: '2', method: 'command.run', params: { command: 'git', args: ['status\nrm -rf /'] } })).resolves.toMatchObject({ ok: false, code: 'bad-request' });
  const preview = await dispatcher.dispatch({ id: '3', method: 'command.run', params: { command: 'git', args: ['status'] } });
  expect(preview).toMatchObject({ ok: true, result: { requiresApproval: true, executed: false, preview: 'git status' } });
  expect(runner.run).not.toHaveBeenCalled();

  runner.run.mockResolvedValueOnce({ code: 1, stdout: 'x'.repeat(20_000), stderr: 'bad', truncated: false });
  const run = await dispatcher.dispatch({ id: '4', method: 'command.run', params: { command: 'git', args: ['status'], approved: true, timeoutMs: 900_000 } });
  expect(runner.run).toHaveBeenCalledWith('git', ['status'], { cwd: '/repo', timeoutMs: 300_000 });
  expect(run).toMatchObject({ ok: true, result: { executed: true, exitCode: 1, truncated: true } });
  expect((run.result as any).stdout.length).toBeLessThan(12_100);
});

it('runs selected test frameworks with approval and redacts runner failures', async () => {
  const { dispatcher, runner } = setup();
  const preview = await dispatcher.dispatch({ id: '1', method: 'tests.run', params: { framework: 'npm-test' } });
  expect(preview).toMatchObject({ ok: true, result: { requiresApproval: true, preview: 'npm test' } });
  await expect(dispatcher.dispatch({ id: '2', method: 'tests.run', params: { framework: 'unknown', approved: true } })).resolves.toMatchObject({ ok: false, code: 'not-allowed' });
  const ran = await dispatcher.dispatch({ id: '3', method: 'tests.run', params: { framework: 'pytest', args: ['-q'], approved: true } });
  expect(ran).toMatchObject({ ok: true, result: { executed: true, exitCode: 0 } });
  expect(runner.run).toHaveBeenLastCalledWith('pytest', ['-q'], { cwd: '/repo' });

  runner.run.mockRejectedValueOnce(new Error('failed with Bearer abcdefghijklmnopqrstuvwxyz123'));
  const failed = await dispatcher.dispatch({ id: '4', method: 'command.run', params: { command: 'git', args: ['status'], approved: true } });
  expect(failed).toMatchObject({ ok: false, code: 'failed' });
  expect(String(failed.error)).not.toContain('abcdefghijklmnopqrstuvwxyz123');
});

it('handles line protocol errors and connects to a line transport', async () => {
  const { dispatcher, runner } = setup();
  const badJson = JSON.parse(await dispatcher.handleLine('{bad'));
  expect(badJson).toMatchObject({ id: '', ok: false, code: 'bad-request' });
  const missingMethod = JSON.parse(await dispatcher.handleLine('{"id":"x","method":"nope"}'));
  expect(missingMethod).toMatchObject({ id: 'x', ok: false, code: 'not-allowed' });

  let handler: ((line: string) => void) | null = null;
  const sent: string[] = [];
  const transport: BridgeTransport = {
    send: (line) => { sent.push(line); },
    onLine: (next) => { handler = next; return () => { handler = null; }; },
  };
  const close = dispatcher.connect(transport);
  (handler as unknown as (line: string) => void)('{"id":"a","method":"command.run","params":{"command":"git","args":["status"],"approved":true}}');
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(runner.run).toHaveBeenCalled();
  expect(JSON.parse(sent[0])).toMatchObject({ id: 'a', ok: true });
  close();
  expect(handler).toBeNull();
});
