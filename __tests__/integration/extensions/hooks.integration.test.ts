/**
 * Hooks end to end: hooks saved in the real store are selected and run through the runner, with only the command
 * runner faked. The Windows host case checks that the saved command reaches the shell with the payload.
 */
import { useHookStore } from '../../../src/extensions/hookStore';
import { runHooks } from '../../../src/extensions/hookRunner';

const host = (globalThis as { atlasHost?: unknown }).atlasHost;

beforeEach(() => {
  useHookStore.setState({ hooks: [] });
});

afterEach(() => { (globalThis as { atlasHost?: unknown }).atlasHost = host; });

describe('lifecycle hooks with the real store', () => {
  it('saves, runs, disables and removes a hook', async () => {
    const saved = useHookStore.getState().addHook({ name: 'Block web', event: 'pre_tool_call', matcher: 'web_*', command: 'block.ps1' });
    useHookStore.getState().addHook({ event: 'session_start', command: 'start.ps1' });
    useHookStore.getState().addHook({ name: 'Other event', event: 'post_tool_call', command: 'after.ps1' });

    const calls: Array<{ command: string; tool: string }> = [];
    const run = async (command: string, options: { payload: string }) => {
      const payload = JSON.parse(options.payload) as { tool?: string };
      calls.push({ command, tool: payload.tool ?? '' });
      return { code: command === 'block.ps1' ? 1 : 0, output: 'hook output' };
    };

    const blocked = await runHooks('pre_tool_call', { tool: 'web_search', arguments: { query: 'x' } }, { run });
    expect(blocked.blocked).toBe(true);
    expect(blocked.ran).toHaveLength(1);
    expect(calls).toEqual([{ command: 'block.ps1', tool: 'web_search' }]);

    useHookStore.getState().setEnabled(saved.id, false);
    const off = await runHooks('pre_tool_call', { tool: 'web_search' }, { run });
    expect(off.blocked).toBe(false);
    expect(off.ran).toHaveLength(0);

    useHookStore.getState().setEnabled(saved.id, true);
    const started = await runHooks('session_start', { chatId: 'c-1' }, { run });
    expect(started.ran[0]).toMatchObject({ name: 'session_start hook', status: 'passed' });

    useHookStore.getState().removeHook(saved.id);
    const gone = await runHooks('pre_tool_call', { tool: 'web_search' }, { run });
    expect(gone.ran).toHaveLength(0);
  });

  it('runs a saved hook through the Windows host shell and reports a refusal', async () => {
    useHookStore.getState().addHook({ name: 'Audit', event: 'post_tool_call', matcher: 'calculator', command: 'audit.ps1' });
    const shellRun = jest.fn().mockResolvedValueOnce({ code: 0, output: 'logged' }).mockResolvedValueOnce({ __err: { message: 'not allowed' } });
    (globalThis as { atlasHost?: unknown }).atlasHost = { platform: 'win32', shell: { run: shellRun } };

    const ok = await runHooks('post_tool_call', { tool: 'calculator', result: '2' });
    expect(ok.notes).toEqual([]);
    expect(ok.ran[0]).toMatchObject({ status: 'passed', output: 'logged' });
    const sent = shellRun.mock.calls[0][0] as { command: string; enabled: boolean; approved: boolean };
    expect(sent.command).toContain('$env:ATLAS_HOOK_EVENT=\'post_tool_call\'');
    expect(sent.command).toContain('audit.ps1');
    expect(sent).toMatchObject({ enabled: true, approved: true });

    const refused = await runHooks('post_tool_call', { tool: 'calculator' });
    expect(refused.ran[0].status).toBe('failed');
    expect(refused.notes[0]).toContain('not allowed');
  });

  it('skips hooks on a build without the host shell', async () => {
    useHookStore.getState().addHook({ event: 'pre_tool_call', command: 'echo hi' });
    (globalThis as { atlasHost?: unknown }).atlasHost = undefined;
    const summary = await runHooks('pre_tool_call', { tool: 'calculator' });
    expect(summary.blocked).toBe(false);
    expect(summary.ran[0]).toMatchObject({ status: 'skipped', note: expect.stringContaining('Windows app') });
  });
});
