/**
 * Step tools ("Work through steps") must go through the same lifecycle hooks as ordinary chat tools: a blocking
 * "before a tool runs" hook stops the step tool, and "after a tool runs" runs with the outcome.
 */
const mockAsk = jest.fn();
jest.mock('../../../src/study/engine', () => ({ askModel: (...a: unknown[]) => mockAsk(...a) }));
const mockTool = jest.fn();
jest.mock('../../../src/services/tools/handlers', () => ({ executeToolCall: (...a: unknown[]) => mockTool(...a) }));

import { useChatStore, useAppStore } from '../../../src/stores';
import { useAgentStore } from '../../../src/stores/agentStore';
import { useProjectStore } from '../../../src/stores/projectStore';
import { runStepsInChat } from '../../../src/services/stepChat';
import { useTasks } from '../../../src/tasks/taskRegistry';
import { useHookStore, type ExtensionHook } from '../../../src/extensions/hookStore';

const hook = (over: Partial<ExtensionHook>): ExtensionHook => ({
  id: 'h', name: 'Guard', event: 'pre_tool_call', matcher: 'calculator', command: 'check.ps1',
  enabled: true, timeoutMs: 1000, createdAt: 1, ...over,
});

const plan = (steps: unknown[]) => (system: string) => Promise.resolve(
  system.startsWith('You break') ? JSON.stringify(steps)
    : system.startsWith('Write the final') ? 'Final answer.' : 'step result',
);

const host = (globalThis as { atlasHost?: unknown }).atlasHost;

beforeEach(() => {
  mockAsk.mockReset();
  mockTool.mockReset();
  useChatStore.setState({ conversations: [], activeConversationId: null } as never);
  useAgentStore.setState({ agents: [] } as never);
  useProjectStore.setState({ projects: [] } as never);
  useTasks.setState({ tasks: [] });
  useAppStore.getState().updateSettings({ enabledTools: ['calculator'] } as never);
  useHookStore.setState({ hooks: [] });
});

afterEach(() => {
  (globalThis as { atlasHost?: unknown }).atlasHost = host;
  useHookStore.setState({ hooks: [] });
});

describe('lifecycle hooks around step tools', () => {
  it('stops a step tool when a before hook fails, and does not run the tool or the after hook', async () => {
    useHookStore.setState({ hooks: [
      hook({ id: 'pre', event: 'pre_tool_call', command: 'block.ps1' }),
      hook({ id: 'post', name: 'Audit', event: 'post_tool_call', matcher: '*', command: 'audit.ps1' }),
    ] });
    const shellRun = jest.fn(async (req: { command: string }) => (
      req.command.includes('block.ps1') ? { code: 1, output: 'no calculator today' } : { code: 0, output: 'logged' }
    ));
    (globalThis as { atlasHost?: unknown }).atlasHost = { platform: 'win32', shell: { run: shellRun } };

    const id = useChatStore.getState().createConversation('m', 'T');
    mockAsk.mockImplementation(plan([{ title: 'calc', tool: 'calculator', args: { expression: '1+1' } }]));

    expect(await runStepsInChat(id, 'what is 1+1?')).toBe(true);
    expect(mockTool).not.toHaveBeenCalled();
    const answer = useChatStore.getState().conversations.find((c) => c.id === id)!.messages.pop()!.content;
    expect(answer).toContain('did not run because a hook stopped it');
    expect(answer).toContain('no calculator today');
    expect(answer).toContain('✗ 1. calc');

    // A tool that never ran does not fire the "after a tool runs" hook, as in the ordinary chat tool loop.
    expect(shellRun).toHaveBeenCalledTimes(1);
    expect(shellRun.mock.calls[0][0].command).toContain("$env:ATLAS_HOOK_EVENT='pre_tool_call'");
    expect(shellRun.mock.calls[0][0].command).toContain('"tool":"calculator"');
  });

  it('runs before and after hooks around a successful step tool, in order', async () => {
    useHookStore.setState({ hooks: [
      hook({ id: 'pre', event: 'pre_tool_call', command: 'check.ps1' }),
      hook({ id: 'post', event: 'post_tool_call', command: 'audit.ps1' }),
    ] });
    const order: string[] = [];
    const shellRun = jest.fn(async (req: { command: string }) => {
      order.push(req.command.includes('check.ps1') ? 'pre' : 'post');
      return { code: 0, output: 'ok' };
    });
    (globalThis as { atlasHost?: unknown }).atlasHost = { platform: 'win32', shell: { run: shellRun } };

    const id = useChatStore.getState().createConversation('m', 'T');
    mockAsk.mockImplementation(plan([{ title: 'calc', tool: 'calculator', args: { expression: '2+2' } }]));
    mockTool.mockImplementation(async () => { order.push('tool'); return { content: '4' }; });

    expect(await runStepsInChat(id, 'add')).toBe(true);
    expect(mockTool).toHaveBeenCalledTimes(1);
    expect(order).toEqual(['pre', 'tool', 'post']);
    expect(shellRun.mock.calls[0][0].command).toContain("'pre_tool_call'");
    expect(shellRun.mock.calls[0][0].command).toContain('"expression":"2+2"');
    expect(shellRun.mock.calls[1][0].command).toContain("'post_tool_call'");
    expect(shellRun.mock.calls[1][0].command).toContain('"ok":true');
    const answer = useChatStore.getState().conversations.find((c) => c.id === id)!.messages.pop()!.content;
    expect(answer).toContain('✓ 1. calc');
  });
});
