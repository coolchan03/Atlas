/**
 * Live Windows Agent Mode integration: the real generation tool loop and gate enforce the run session.
 * A screen action before any look is refused without a prompt, an out-of-scope file move is refused before the
 * tool runs, and an in-scope action after a look runs and is recorded in the saved checkpoint.
 */
import { runToolLoop, ToolLoopContext } from '../../../src/services/generationToolLoop';
import { useChatStore } from '../../../src/stores';
import { useToolApprovals } from '../../../src/services/tools/toolApprovals';
import { useWritableRoots, DEFAULT_WRITABLE_SCOPE } from '../../../src/services/tools/writableRoots';
import * as liveRun from '../../../src/windowsAgent/liveRun';
import { resetWindowsLiveRunsForTests } from '../../../src/windowsAgent/liveRun';
import { runStepsInChat } from '../../../src/services/stepChat';
import { resetStores } from '../../utils/testHelpers';
import type { ToolCall } from '../../../src/services/tools/types';
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('../../../src/services/llm');
jest.mock('../../../src/services/litert');
jest.mock('../../../src/services/activeModelService');
jest.mock('../../../src/services/tools', () => ({
  getToolsAsOpenAISchema: jest.fn(() => []),
  executeToolCall: jest.fn(),
}));
jest.mock('../../../src/services/tools/handlers', () => ({ executeToolCall: jest.fn() }));
jest.mock('../../../src/study/engine', () => ({ askModel: jest.fn() }));
jest.mock('../../../src/services/tools/toolApprovalRequests', () => ({
  ...jest.requireActual('../../../src/services/tools/toolApprovalRequests'),
  askForToolApproval: jest.fn(),
}));
jest.mock('../../../src/windowsHost/screenTools', () => ({
  ...jest.requireActual('../../../src/windowsHost/screenTools'),
  lastObservedWindow: jest.fn(),
  cancelScreenLease: jest.fn(async () => ({})),
  releaseScreenLease: jest.fn(async () => ({})),
}));
jest.mock('../../../src/stores', () => {
  const { useChatStore: realChatStore } = jest.requireActual('../../../src/stores/chatStore');
  const { useAppStore: realAppStore } = jest.requireActual('../../../src/stores/appStore');
  return {
    useChatStore: realChatStore,
    useAppStore: realAppStore,
    useRemoteServerStore: { getState: () => ({ activeServerId: null, activeRemoteTextModelId: null }) },
  };
});

const { llmService } = require('../../../src/services/llm');
const { liteRTService } = require('../../../src/services/litert');
const { executeToolCall } = require('../../../src/services/tools');
const { executeToolCall: stepExecuteToolCall } = require('../../../src/services/tools/handlers');
const { askModel } = require('../../../src/study/engine');
const { askForToolApproval } = require('../../../src/services/tools/toolApprovalRequests');
const { lastObservedWindow } = require('../../../src/windowsHost/screenTools');

const WINDOW = {
  application: 'Notepad', title: 'notes.txt - Notepad', targetId: 'hwnd:42', focused: true,
  bounds: { x: 0, y: 0, width: 1200, height: 800 },
};

function makeCtx(tools: string[], message: string): ToolLoopContext & { onFinalResponse: jest.Mock } {
  const conversationId = useChatStore.getState().createConversation('test-model');
  useChatStore.getState().setConversationAgentMode(conversationId, true);
  for (const tool of tools) useToolApprovals.getState().allowForChat(conversationId, tool);
  return {
    conversationId,
    messages: [
      { id: 'sys', role: 'system', content: 'You are helpful.', timestamp: 0 },
      { id: 'u1', role: 'user', content: message, timestamp: 1 },
    ],
    enabledToolIds: tools,
    isAborted: () => false,
    onThinkingDone: jest.fn(),
    onFinalResponse: jest.fn(),
  };
}

const resultText = (callIndex: number): string => {
  const messages = llmService.generateResponseWithTools.mock.calls[callIndex][0] as Array<{ role: string; content: string }>;
  return messages.filter((m) => m.role === 'tool').map((m) => m.content).join('\n');
};

beforeEach(async () => {
  delete (globalThis as any).atlasHost;
  (globalThis as any).atlasHost = { ext: async () => ({}), shell: { run: async () => ({}) } };
  resetStores();
  useWritableRoots.getState().clearRoots(DEFAULT_WRITABLE_SCOPE);
  await resetWindowsLiveRunsForTests();
  jest.clearAllMocks();
  liteRTService.isModelLoaded.mockReturnValue(false);
  llmService.isModelLoaded.mockReturnValue(true);
  llmService.stopGeneration.mockResolvedValue(undefined);
  lastObservedWindow.mockReturnValue(WINDOW);
  executeToolCall.mockResolvedValue({ name: 'tool', content: 'Done.', durationMs: 1 });
  askForToolApproval.mockReset();
  askModel.mockReset();
  stepExecuteToolCall.mockReset();
  stepExecuteToolCall.mockResolvedValue({ name: 'tool', content: 'Done.', durationMs: 1 });
});

afterEach(async () => {
  await resetWindowsLiveRunsForTests();
  delete (globalThis as any).atlasHost;
});

describe('live Windows Agent Mode run rules', () => {
  it('refuses a screen action before a look, then allows it after the look and saves the checkpoint', async () => {
    const click = (id: string): ToolCall => ({ id, name: 'screen_click', arguments: { element: 1 } });
    llmService.generateResponseWithTools
      .mockResolvedValueOnce({ fullResponse: '', toolCalls: [click('click-1')] })
      .mockResolvedValueOnce({ fullResponse: '', toolCalls: [{ id: 'look-1', name: 'screen_look', arguments: {} }] })
      .mockResolvedValueOnce({ fullResponse: '', toolCalls: [click('click-2')] })
      .mockResolvedValueOnce({ fullResponse: 'Done.', toolCalls: [] });
    const ctx = makeCtx(['screen_look', 'screen_click'], 'Click Save in Notepad.');
    await runToolLoop(ctx);

    // The first click was refused before the tool ran; only the look and the second click ran.
    const names = (executeToolCall.mock.calls as Array<[ToolCall]>).map(([call]) => call.name);
    expect(names).toEqual(['screen_look', 'screen_click']);
    expect(resultText(1)).toMatch(/Look at the screen with screen_look before using screen actions/);
    expect(executeToolCall.mock.calls[1][0].context).toMatchObject({ taskId: `chat:${ctx.conversationId}` });

    const saved = JSON.parse(String(await AsyncStorage.getItem(`atlas-windows-live-run:${ctx.conversationId}`)));
    expect(saved.state.phase).toBe('completed');
    expect(saved.state.step).toBe(1);
    expect(saved.state.checkpoint.completedEffectIds).toEqual(['screen:screen_click:{element:1}']);
  });

  it('refuses an out-of-scope file move before the tool runs and runs the in-scope move', async () => {
    useWritableRoots.getState().setRoots(DEFAULT_WRITABLE_SCOPE, ['C:\\Work']);
    const outside: ToolCall = { id: 'move-out', name: 'move_file', arguments: { from: 'C:\\Other\\a.txt', to: 'C:\\Work\\b.txt' } };
    const inside: ToolCall = { id: 'move-in', name: 'move_file', arguments: { from: 'C:\\Work\\a.txt', to: 'C:\\Work\\b.txt' } };
    llmService.generateResponseWithTools
      .mockResolvedValueOnce({ fullResponse: '', toolCalls: [outside] })
      .mockResolvedValueOnce({ fullResponse: '', toolCalls: [inside] })
      .mockResolvedValueOnce({ fullResponse: 'Done.', toolCalls: [] });
    const ctx = makeCtx(['move_file'], 'Move a.txt into b.txt.');
    await runToolLoop(ctx);

    expect(executeToolCall).toHaveBeenCalledTimes(1);
    expect(executeToolCall.mock.calls[0][0].arguments).toEqual(inside.arguments);
    expect(resultText(1)).toMatch(/outside this project's writable roots/);
  });

  it('asks the person for a high-impact step even when the chat pre-allows the tool, and stops when they say no', async () => {
    const send: ToolCall = { id: 'mail-1', name: 'email', arguments: { action: 'send', to: 'a@example.test', subject: 'Hi', body: 'Hello' } };
    llmService.generateResponseWithTools
      .mockResolvedValueOnce({ fullResponse: '', toolCalls: [send] })
      .mockResolvedValueOnce({ fullResponse: 'Done.', toolCalls: [] });
    const ctx = makeCtx(['email'], 'Send the email.');
    askForToolApproval.mockResolvedValueOnce('deny');
    await runToolLoop(ctx);
    expect(askForToolApproval).toHaveBeenCalledTimes(1);
    expect(executeToolCall).not.toHaveBeenCalled();
    expect(resultText(1)).toMatch(/did not allow/);
  });

  it('runs a high-impact step only after the person approves its real prompt', async () => {
    const send: ToolCall = { id: 'mail-2', name: 'email', arguments: { action: 'send', to: 'a@example.test', subject: 'Hi', body: 'Hello' } };
    llmService.generateResponseWithTools
      .mockResolvedValueOnce({ fullResponse: '', toolCalls: [send] })
      .mockResolvedValueOnce({ fullResponse: 'Done.', toolCalls: [] });
    const ctx = makeCtx(['email'], 'Send the email.');
    askForToolApproval.mockResolvedValueOnce('once');
    await runToolLoop(ctx);
    expect(askForToolApproval).toHaveBeenCalledTimes(1);
    expect(executeToolCall).toHaveBeenCalledTimes(1);
    const saved = JSON.parse(String(await AsyncStorage.getItem(`atlas-windows-live-run:${ctx.conversationId}`)));
    expect(saved.state.phase).toBe('completed');
    expect(saved.state.checkpoint.completedEffectIds.some((id: string) => id.startsWith('mail:'))).toBe(true);
  });

  it('accepts a fresh look after an action that changes the active window instead of pausing', async () => {
    const OTHER = { ...WINDOW, targetId: 'hwnd:99', title: 'Untitled - Notepad' };
    lastObservedWindow.mockReturnValueOnce(WINDOW).mockReturnValueOnce(OTHER);
    llmService.generateResponseWithTools
      .mockResolvedValueOnce({ fullResponse: '', toolCalls: [{ id: 'look-1', name: 'screen_look', arguments: {} }] })
      .mockResolvedValueOnce({ fullResponse: '', toolCalls: [{ id: 'launch-1', name: 'screen_launch', arguments: { target: 'notepad' } }] })
      .mockResolvedValueOnce({ fullResponse: '', toolCalls: [{ id: 'look-2', name: 'screen_look', arguments: {} }] })
      .mockResolvedValueOnce({ fullResponse: '', toolCalls: [{ id: 'click-1', name: 'screen_click', arguments: { element: 1 } }] })
      .mockResolvedValueOnce({ fullResponse: 'Done.', toolCalls: [] });
    const ctx = makeCtx(['screen_look', 'screen_launch', 'screen_click'], 'Open Notepad and click Save.');
    await runToolLoop(ctx);
    const names = (executeToolCall.mock.calls as Array<[ToolCall]>).map(([call]) => call.name);
    expect(names).toEqual(['screen_look', 'screen_launch', 'screen_look', 'screen_click']);
    const saved = JSON.parse(String(await AsyncStorage.getItem(`atlas-windows-live-run:${ctx.conversationId}`)));
    expect(saved.state.phase).toBe('completed');
    expect(saved.state.checkpoint.completedEffectIds).toContain('screen:screen_click:{element:1}');
  });

  it('allows repeating the same screen click in one run after a fresh look each time', async () => {
    const click = (id: string): ToolCall => ({ id, name: 'screen_click', arguments: { element: 1 } });
    llmService.generateResponseWithTools
      .mockResolvedValueOnce({ fullResponse: '', toolCalls: [{ id: 'look-1', name: 'screen_look', arguments: {} }] })
      .mockResolvedValueOnce({ fullResponse: '', toolCalls: [click('click-1')] })
      .mockResolvedValueOnce({ fullResponse: '', toolCalls: [{ id: 'look-2', name: 'screen_look', arguments: {} }] })
      .mockResolvedValueOnce({ fullResponse: '', toolCalls: [click('click-2')] })
      .mockResolvedValue({ fullResponse: 'Done.', toolCalls: [] });
    const ctx = makeCtx(['screen_look', 'screen_click'], 'Click Next twice.');
    await runToolLoop(ctx);
    const names = (executeToolCall.mock.calls as Array<[ToolCall]>).map(([call]) => call.name);
    expect(names).toEqual(['screen_look', 'screen_click', 'screen_look', 'screen_click']);
    expect(resultText(3)).not.toMatch(/already finished/);
  });

  it('allows repeating the same shell command in one run', async () => {
    const shell = (id: string): ToolCall => ({ id, name: 'run_shell', arguments: { command: 'git status' } });
    askForToolApproval.mockResolvedValue('once');
    llmService.generateResponseWithTools
      .mockResolvedValueOnce({ fullResponse: '', toolCalls: [shell('shell-1')] })
      .mockResolvedValueOnce({ fullResponse: '', toolCalls: [shell('shell-2')] })
      .mockResolvedValueOnce({ fullResponse: 'Done.', toolCalls: [] });
    const ctx = makeCtx(['run_shell'], 'Run git status twice.');
    useChatStore.setState((state) => ({
      conversations: state.conversations.map((c) => (c.id === ctx.conversationId ? { ...c, agentId: 'coder', kind: 'coding' } : c)),
    }));
    await runToolLoop(ctx);
    const names = (executeToolCall.mock.calls as Array<[ToolCall]>).map(([call]) => call.name);
    expect(names).toEqual(['run_shell', 'run_shell']);
    expect(resultText(2)).not.toMatch(/already finished/);
  });

  it('blocks PC tools when the Windows run session cannot start (no fail-open)', async () => {
    const spy = jest.spyOn(liveRun, 'beginWindowsLiveRun').mockRejectedValueOnce(new Error('storage failed'));
    const move: ToolCall = { id: 'move-1', name: 'move_file', arguments: { from: 'C:\\Work\\a.txt', to: 'C:\\Work\\b.txt' } };
    llmService.generateResponseWithTools
      .mockResolvedValueOnce({ fullResponse: '', toolCalls: [move] })
      .mockResolvedValueOnce({ fullResponse: 'Done.', toolCalls: [] });
    const ctx = makeCtx(['move_file'], 'Move a.txt to b.txt.');
    try {
      await runToolLoop(ctx);
    } finally { spy.mockRestore(); }
    expect(executeToolCall).not.toHaveBeenCalled();
    expect(resultText(1)).toMatch(/run session could not start/i);
  });

  it('starts a fresh run on a new turn after pause, keeps finished effects from replaying, and preserves non-completed state', async () => {
    const id = useChatStore.getState().createConversation('test-model');
    useChatStore.getState().setConversationAgentMode(id, true);
    await liveRun.beginWindowsLiveRun({ chatId: id, request: 'Move a file' });
    const perform = jest.fn(async () => ({ name: 'move_file', content: 'Moved.', durationMs: 1 }));
    const move: ToolCall = { id: 'm1', name: 'move_file', arguments: { from: 'C:\\Work\\a.txt', to: 'C:\\Work\\b.txt' } };
    await liveRun.runWindowsLiveTool(move, id, { perform, approvedByPerson: false });
    expect(perform).toHaveBeenCalledTimes(1);
    await liveRun.endWindowsLiveRun(id, { interrupted: true });
    const paused = JSON.parse(String(await AsyncStorage.getItem(`atlas-windows-live-run:${id}`)));
    expect(paused.state.phase).toBe('paused');
    expect(paused.state.checkpoint.completedEffectIds).toHaveLength(1);
    expect(paused.state.checkpoint.completedEffectIds[0]).toMatch(/^move:\[.*a\.txt.*b\.txt/);

    // The next turn is a fresh run, not stuck paused; the finished move still cannot replay.
    await liveRun.beginWindowsLiveRun({ chatId: id, request: 'Move another file' });
    expect(liveRun.windowsLiveToolRefusal(move, id)).toMatch(/already finished/);
    expect(liveRun.windowsLiveToolRefusal({ id: 'm2', name: 'move_file', arguments: { from: 'C:\\Work\\a.txt', to: 'C:\\Work\\c.txt' } }, id)).toBeUndefined();
    await liveRun.endWindowsLiveRun(id);

    // A high-impact step without person approval leaves the run awaiting authorization; an ordinary end keeps that state.
    const id2 = useChatStore.getState().createConversation('test-model');
    useChatStore.getState().setConversationAgentMode(id2, true);
    await liveRun.beginWindowsLiveRun({ chatId: id2, request: 'Send the invoice' });
    const send: ToolCall = { id: 's1', name: 'email', arguments: { action: 'send', to: 'a@example.test', subject: 'Invoice', body: 'Attached' } };
    await expect(liveRun.runWindowsLiveTool(send, id2, { perform, approvedByPerson: false })).rejects.toThrow(/explicit permission/);
    await liveRun.endWindowsLiveRun(id2);
    const waiting = JSON.parse(String(await AsyncStorage.getItem(`atlas-windows-live-run:${id2}`)));
    expect(waiting.state.phase).toBe('awaiting-authorization');
  });

  it('enforces the live run inside work-through-steps chats', async () => {
    const planFor = (steps: unknown[]) => (system: string) => Promise.resolve(
      system.startsWith('You break') ? JSON.stringify(steps) : system.startsWith('Write the final') ? 'Final answer.' : 'step result',
    );
    const makeStepsChat = (): string => {
      const id = useChatStore.getState().createConversation('test-model', 'Steps');
      useChatStore.getState().setConversationAgentMode(id, true);
      useChatStore.setState((state) => ({
        conversations: state.conversations.map((c) => (c.id === id ? { ...c, enabledTools: ['screen_look', 'screen_click'] } : c)),
      }));
      useToolApprovals.getState().allowForChat(id, 'screen_look');
      useToolApprovals.getState().allowForChat(id, 'screen_click');
      return id;
    };

    const first = makeStepsChat();
    askModel.mockImplementation(planFor([{ title: 'click', tool: 'screen_click', args: { element: 1 } }]));
    expect(await runStepsInChat(first, 'Click Save.')).toBe(true);
    expect(stepExecuteToolCall).not.toHaveBeenCalled();
    const firstReply = useChatStore.getState().conversations.find((c) => c.id === first)!.messages.at(-1)!.content;
    expect(firstReply).toMatch(/Look at the screen with screen_look/);

    const second = makeStepsChat();
    askModel.mockImplementation(planFor([
      { title: 'look', tool: 'screen_look', args: {} },
      { title: 'click', tool: 'screen_click', args: { element: 1 } },
    ]));
    expect(await runStepsInChat(second, 'Look and click Save.')).toBe(true);
    const names = (stepExecuteToolCall.mock.calls as Array<[ToolCall]>).map(([call]) => call.name);
    expect(names).toEqual(['screen_look', 'screen_click']);
    const secondReply = useChatStore.getState().conversations.find((c) => c.id === second)!.messages.at(-1)!.content;
    expect(secondReply).toMatch(/✓ 1\. look/);
    expect(secondReply).toMatch(/✓ 2\. click/);
  });
});
