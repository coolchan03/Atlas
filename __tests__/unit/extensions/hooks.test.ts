import {
  cleanHookName, cleanHookTimeout, cleanMatcher, hooksFor, matcherMatches, normalizeHook, restoreHooks, useHookStore,
  type ExtensionHook, type HookEvent,
} from '../../../src/extensions/hookStore';
import {
  blockedToolMessage, commandWithHookEnv, hookPayloadJson, runHookCommand, runHooks,
  type HookCommandOptions, type HookCommandRunner,
} from '../../../src/extensions/hookRunner';

const hook = (over: Partial<ExtensionHook> = {}): ExtensionHook => ({
  id: 'h1', name: 'Guard', event: 'pre_tool_call', matcher: 'calculator', command: 'exit 0',
  enabled: true, timeoutMs: 1000, createdAt: 1, ...over,
});

const host = (globalThis as { atlasHost?: unknown }).atlasHost;

afterEach(() => { (globalThis as { atlasHost?: unknown }).atlasHost = host; });

describe('hook store helpers', () => {
  it('normalizes a hook and refuses one without an event or command', () => {
    expect(normalizeHook({ event: 'post_tool_call', command: '  run.ps1  ', matcher: ' web_* ' })).toMatchObject({
      name: 'post_tool_call hook', event: 'post_tool_call', command: 'run.ps1', matcher: 'web_*', enabled: true,
    });
    expect(() => normalizeHook({ event: 'bad' as HookEvent, command: 'x' })).toThrow(/event/);
    expect(() => normalizeHook({ event: 'pre_tool_call', command: '   ' })).toThrow(/command/);
    expect(cleanHookName('', 'session_start')).toBe('session_start hook');
    expect(cleanMatcher(undefined)).toBe('');
  });

  it('keeps time limits inside the allowed range', () => {
    expect(cleanHookTimeout(undefined)).toBe(15000);
    expect(cleanHookTimeout(10)).toBe(500);
    expect(cleanHookTimeout(999999)).toBe(60000);
    expect(cleanHookTimeout(2500)).toBe(2500);
  });

  it('matches tools by exact name, prefix wildcard or all', () => {
    expect(matcherMatches('', 'calculator')).toBe(true);
    expect(matcherMatches('*', 'anything')).toBe(true);
    expect(matcherMatches('Calculator', 'calculator')).toBe(true);
    expect(matcherMatches('web_*', 'web_search')).toBe(true);
    expect(matcherMatches('web_*', 'read_url')).toBe(false);
    expect(matcherMatches('github_*')).toBe(false);
  });

  it('picks only enabled hooks for the event that match the tool', () => {
    const hooks = [
      hook(),
      hook({ id: 'h2', enabled: false }),
      hook({ id: 'h3', event: 'post_tool_call' }),
      hook({ id: 'h4', matcher: 'web_search' }),
    ];
    expect(hooksFor(hooks, 'pre_tool_call', 'calculator').map((h) => h.id)).toEqual(['h1']);
    expect(hooksFor(hooks, 'pre_tool_call', 'web_search').map((h) => h.id)).toEqual(['h4']);
  });

  it('runs session hooks only when the matcher applies to every tool (empty or *)', () => {
    const hooks = [
      hook({ id: 'all', event: 'session_start', matcher: '' }),
      hook({ id: 'star', event: 'session_start', matcher: '*' }),
      hook({ id: 'tool-only', event: 'session_start', matcher: 'calculator' }),
      hook({ id: 'prefix', event: 'session_end', matcher: 'web_*' }),
    ];
    expect(hooksFor(hooks, 'session_start').map((h) => h.id)).toEqual(['all', 'star']);
    expect(hooksFor(hooks, 'session_end')).toEqual([]);
  });

  it('restores only well-formed hooks from saved data', () => {
    const restored = restoreHooks([
      null, { event: 'pre_tool_call', command: 'ok' }, { event: 'nope', command: 'x' }, { event: 'session_start', command: ' ' },
      { id: 'a', event: 'session_end', command: 'bye', enabled: false, timeoutMs: 1, createdAt: 5 },
    ]);
    expect(restored).toHaveLength(2);
    expect(restored[1]).toMatchObject({ id: 'a', event: 'session_end', command: 'bye', enabled: false, timeoutMs: 500 });
  });
});

describe('hook runner', () => {
  it('builds a JSON payload for the environment and cuts a large one safely', () => {
    expect(JSON.parse(hookPayloadJson('session_start', { chatId: 'c1' }))).toEqual({ event: 'session_start', chatId: 'c1' });
    const big = hookPayloadJson('post_tool_call', { tool: 'x', text: 'a'.repeat(20000) });
    expect(big.length).toBeLessThanOrEqual(8000);
    expect(JSON.parse(big)).toMatchObject({ truncated: true, preview: expect.stringContaining('"tool":"x"') });
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(JSON.parse(hookPayloadJson('post_tool_call', cyclic))).toEqual({ event: 'post_tool_call' });
  });

  it('puts the event and payload in the environment for PowerShell or a plain shell', () => {
    (globalThis as { atlasHost?: unknown }).atlasHost = undefined;
    expect(commandWithHookEnv('echo hi', 'session_start', '{"a":1}')).toBe(
      `ATLAS_HOOK_EVENT='session_start' ATLAS_HOOK_PAYLOAD='{"a":1}' echo hi`,
    );
    (globalThis as { atlasHost?: unknown }).atlasHost = { platform: 'win32' };
    expect(commandWithHookEnv("echo 'it''s'", 'pre_tool_call', "{\"x\":\"o'k\"}")).toBe(
      "$env:ATLAS_HOOK_EVENT='pre_tool_call'; $env:ATLAS_HOOK_PAYLOAD='{\"x\":\"o''k\"}'; echo 'it''s'",
    );
  });

  it('does nothing when no hook matches the event', async () => {
    const run = jest.fn();
    const summary = await runHooks('pre_tool_call', { tool: 'calculator' }, { hooks: [hook({ event: 'session_end' })], run });
    expect(summary).toEqual({ event: 'pre_tool_call', ran: [], blocked: false, notes: [] });
    expect(run).not.toHaveBeenCalled();
  });

  it('passes the command, event, payload and time limit to the runner', async () => {
    const run: jest.Mock = jest.fn().mockResolvedValue({ code: 0, output: 'done' });
    const summary = await runHooks('pre_tool_call', { tool: 'calculator', arguments: { expression: '1+1' } }, {
      hooks: [hook({ command: 'check.ps1', timeoutMs: 1234 })], run,
    });
    expect(summary.blocked).toBe(false);
    expect(summary.ran[0]).toMatchObject({ id: 'h1', status: 'passed', code: 0, output: 'done' });
    expect(run).toHaveBeenCalledWith('check.ps1', {
      timeoutMs: 1234, event: 'pre_tool_call', payload: expect.stringContaining('"expression":"1+1"'),
    });
  });

  it('blocks a tool only when a "before a tool runs" hook fails', async () => {
    const fail: HookCommandRunner = async () => ({ code: 2, output: 'no writes today' });
    const before = await runHooks('pre_tool_call', { tool: 'calculator' }, { hooks: [hook()], run: fail });
    expect(before.blocked).toBe(true);
    expect(before.ran[0].status).toBe('failed');
    expect(blockedToolMessage(before, 'calculator')).toContain('no writes today');
    expect(blockedToolMessage(before, 'calculator')).toContain('did not run because a hook stopped it');

    const after = await runHooks('post_tool_call', { tool: 'calculator' }, { hooks: [hook({ event: 'post_tool_call' })], run: fail });
    expect(after.blocked).toBe(false);
    expect(blockedToolMessage(after, 'calculator')).toBe('');
  });

  it('reports a skipped hook, a thrown runner and a timeout without throwing', async () => {
    const sessionHook = hook({ event: 'session_start', matcher: '' });
    const skipped = await runHooks('session_start', {}, { hooks: [sessionHook], run: async () => ({ code: -1, skipped: true, note: 'Only on Windows.' }) });
    expect(skipped.ran[0]).toMatchObject({ status: 'skipped', note: 'Only on Windows.' });

    const thrown = await runHooks('session_start', {}, { hooks: [sessionHook], run: async () => { throw new Error('boom'); } });
    expect(thrown.ran[0]).toMatchObject({ status: 'error', note: expect.stringContaining('boom') });

    const never: HookCommandRunner = () => new Promise(() => {});
    const slow = await runHooks('pre_tool_call', { tool: 'calculator' }, { hooks: [hook()], run: never, timeoutMs: 10 });
    expect(slow.ran[0].status).toBe('timed-out');
    expect(slow.blocked).toBe(true);
    expect(blockedToolMessage(slow, 'calculator')).toContain('time limit');
  });

  it('blocks a tool when a before hook times out or breaks, but not when it is skipped or a post hook fails', async () => {
    const never: HookCommandRunner = () => new Promise(() => {});
    const timedOut = await runHooks('pre_tool_call', { tool: 'calculator' }, { hooks: [hook()], run: never, timeoutMs: 10 });
    expect(timedOut.blocked).toBe(true);
    expect(blockedToolMessage(timedOut, 'calculator')).toContain('did not run because a hook stopped it');

    const broken: HookCommandRunner = async () => { throw new Error('shell exploded'); };
    const errored = await runHooks('pre_tool_call', { tool: 'calculator' }, { hooks: [hook()], run: broken });
    expect(errored.ran[0].status).toBe('error');
    expect(errored.blocked).toBe(true);
    expect(blockedToolMessage(errored, 'calculator')).toContain('shell exploded');

    const skipped = await runHooks('pre_tool_call', { tool: 'calculator' }, { hooks: [hook()], run: async () => ({ code: -1, skipped: true, note: 'Only on Windows.' }) });
    expect(skipped.blocked).toBe(false);
    expect(blockedToolMessage(skipped, 'calculator')).toBe('');

    const late = await runHooks('post_tool_call', { tool: 'calculator' }, { hooks: [hook({ event: 'post_tool_call' })], run: never, timeoutMs: 10 });
    expect(late.ran[0].status).toBe('timed-out');
    expect(late.blocked).toBe(false);
  });

  it('gives the runner and the Windows shell the chosen folder', async () => {
    const run: jest.Mock = jest.fn().mockResolvedValue({ code: 0, output: '' });
    await runHooks('pre_tool_call', { tool: 'calculator' }, { hooks: [hook()], run, cwd: 'C:\\work' });
    expect(run).toHaveBeenCalledWith('exit 0', expect.objectContaining({ cwd: 'C:\\work' }));

    const shellRun = jest.fn().mockResolvedValue({ code: 0, output: 'ok' });
    (globalThis as { atlasHost?: unknown }).atlasHost = { platform: 'win32', shell: { run: shellRun } };
    await runHookCommand('check.ps1', { timeoutMs: 1000, event: 'pre_tool_call', payload: '{}', cwd: 'D:\\repo' });
    expect(shellRun).toHaveBeenCalledWith(expect.objectContaining({ cwd: 'D:\\repo' }));
    await runHookCommand('check.ps1', { timeoutMs: 1000, event: 'pre_tool_call', payload: '{}' });
    expect(shellRun.mock.calls[1][0]).toHaveProperty('cwd');
  });

  it('skips in builds without the Windows shell and runs through the host shell when it exists', async () => {
    (globalThis as { atlasHost?: unknown }).atlasHost = undefined;
    await expect(runHookCommand('echo hi', { timeoutMs: 1000, event: 'session_start', payload: '{}' })).resolves.toMatchObject({
      skipped: true, note: expect.stringContaining('Windows app'),
    });

    const run = jest.fn().mockResolvedValue({ code: 0, output: 'ok' });
    (globalThis as { atlasHost?: unknown }).atlasHost = { platform: 'win32', shell: { run } };
    const result = await runHookCommand('check.ps1', { timeoutMs: 2000, event: 'pre_tool_call', payload: '{"tool":"x"}' });
    expect(result).toEqual({ code: 0, output: 'ok' });
    expect(run).toHaveBeenCalledWith(expect.objectContaining({
      command: expect.stringContaining('$env:ATLAS_HOOK_EVENT=\'pre_tool_call\''),
      enabled: true, approved: true, timeoutMs: 2000,
    }));
    expect((run.mock.calls[0][0] as { command: string }).command).toContain('check.ps1');

    run.mockResolvedValueOnce({ __err: { message: 'refused' } });
    const refused: HookCommandOptions = { timeoutMs: 2000, event: 'pre_tool_call', payload: '{}' };
    await expect(runHookCommand('bad', refused)).resolves.toMatchObject({ code: -1, note: expect.stringContaining('refused') });
    run.mockResolvedValueOnce({ code: -1, timedOut: true, output: 'slow' });
    await expect(runHookCommand('slow', refused)).resolves.toMatchObject({ code: -1, note: expect.stringContaining('time limit') });
  });

  it('blocks a tool when the Windows host refuses a before hook', async () => {
    useHookStore.setState({ hooks: [hook({ command: 'guard.ps1' })] });
    const shellRun = jest.fn().mockResolvedValue({ __err: { message: 'not approved' } });
    (globalThis as { atlasHost?: unknown }).atlasHost = { platform: 'win32', shell: { run: shellRun } };
    const summary = await runHooks('pre_tool_call', { tool: 'calculator' });
    expect(summary.blocked).toBe(true);
    expect(blockedToolMessage(summary, 'calculator')).toContain('not approved');
    useHookStore.setState({ hooks: [] });
  });
});
