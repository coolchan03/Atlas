/** Integration: Agent Mode preflight prepares a managed goal, handles blockers and keeps one-step chats ordinary (L04). */
import { runToolLoop, type ToolLoopContext } from '../../../src/services/generationToolLoop';
import { getGoal, useGoalStore } from '../../../src/goals/goalStore';
import { useChatStore } from '../../../src/stores';
import { useToolApprovals } from '../../../src/services/tools/toolApprovals';
import { resetStores } from '../../utils/testHelpers';

jest.mock('../../../src/services/llm');
jest.mock('../../../src/services/litert');
jest.mock('../../../src/services/activeModelService');
jest.mock('../../../src/services/tools/extensions', () => ({ getToolExtensions: () => [] }));
jest.mock('../../../src/services/litertToolSelector', () => ({ selectRelevantTools: jest.fn() }));

const mockExecuteToolCall = jest.fn();
jest.mock('../../../src/services/tools', () => ({
  getToolsAsOpenAISchema: () => [{ type: 'function', function: { name: 'goal' } }],
  executeToolCall: (call: unknown) => mockExecuteToolCall(call),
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
const generate = llmService.generateResponseWithTools as jest.Mock;

function makeAgentChat(): string {
  const chatId = useChatStore.getState().createConversation('test-model');
  useChatStore.setState((state) => ({
    conversations: state.conversations.map((c) => (c.id === chatId ? { ...c, agentMode: true } : c)),
    activeConversationId: chatId,
  }));
  useToolApprovals.getState().allowForChat(chatId, 'goal');
  return chatId;
}

function context(chatId: string, text: string, enabledToolIds: string[] = ['goal']): ToolLoopContext {
  return {
    conversationId: chatId,
    messages: [
      { id: 'sys', role: 'system', content: 'You are helpful.', timestamp: 0 },
      { id: 'u1', role: 'user', content: text, timestamp: 1 },
    ],
    enabledToolIds,
    isAborted: () => false,
    onThinkingDone: jest.fn(),
    onFinalResponse: jest.fn(),
    onStream: jest.fn(),
  };
}

beforeEach(() => {
  resetStores();
  useGoalStore.setState({ goals: {} });
  useToolApprovals.setState({ allowedByChat: {}, alwaysAllowed: [], runGranted: {} });
  jest.clearAllMocks();
  generate.mockReset();
  mockExecuteToolCall.mockReset();
  liteRTService.isModelLoaded.mockReturnValue(false);
  liteRTService.prepareConversation.mockResolvedValue(undefined);
  liteRTService.generateRaw.mockResolvedValue('');
  llmService.isModelLoaded.mockReturnValue(true);
  llmService.supportsToolCalling.mockReturnValue(true);
  llmService.stopGeneration.mockResolvedValue(undefined);
});

it('prepares a managed goal and plan for a multi-step Agent Mode task, then completes with proof', async () => {
  const chatId = makeAgentChat();
  mockExecuteToolCall.mockImplementation(async (call: { id: string; name: string; arguments: Record<string, unknown> }) => {
    const text = useGoalStore.getState().run(chatId, call.arguments).text;
    return { toolCallId: call.id, name: call.name, content: text, durationMs: 1 };
  });
  generate
    .mockResolvedValueOnce({
      fullResponse: '', toolCalls: [{ id: 'g1', name: 'goal', arguments: { action: 'complete', text: 'Report saved and checked', evidence: ['report.md'] } }],
    })
    .mockResolvedValueOnce({ fullResponse: 'All done.', toolCalls: [] });

  const ctx = context(chatId, 'Research three sources, compare their claims, write a short report and save it as a document.');
  await runToolLoop(ctx);

  expect(generate).toHaveBeenCalledTimes(2);
  const firstMessages = generate.mock.calls[0][0] as Array<{ role: string; content: string }>;
  expect(firstMessages.some((m) => m.role === 'system' && m.content.includes('MANAGED AGENT RUN'))).toBe(true);
  expect(firstMessages.some((m) => m.role === 'system' && /Find and read reliable sources/.test(m.content))).toBe(true);
  expect(mockExecuteToolCall).toHaveBeenCalledWith(expect.objectContaining({ name: 'goal' }));
  expect(getGoal(chatId)).toMatchObject({ status: 'done', managed: true, note: 'Report saved and checked' });
  expect(getGoal(chatId)?.plan?.length).toBeGreaterThanOrEqual(2);
  expect(ctx.onFinalResponse).toHaveBeenCalledWith('All done.');
});

it('returns one plain blocker with a remedy when a required capability is missing', async () => {
  const chatId = makeAgentChat();
  const ctx = context(chatId, 'Send an email to my client with the invoice.', ['goal', 'web_search']);
  await runToolLoop(ctx);

  expect(generate).not.toHaveBeenCalled();
  expect(mockExecuteToolCall).not.toHaveBeenCalled();
  expect(getGoal(chatId)).toBeNull();
  expect(ctx.onThinkingDone).toHaveBeenCalled();
  expect(ctx.onFinalResponse).toHaveBeenCalledWith(expect.stringContaining('connected mailbox'));
});

it('leaves a one-step Agent Mode question as an ordinary turn with no managed goal', async () => {
  const chatId = makeAgentChat();
  generate.mockResolvedValueOnce({ fullResponse: 'Paris.', toolCalls: [] });
  const ctx = context(chatId, 'What is the capital of France?');
  await runToolLoop(ctx);

  expect(generate).toHaveBeenCalledTimes(1);
  expect(getGoal(chatId)).toBeNull();
  expect(ctx.onFinalResponse).toHaveBeenCalledWith('Paris.');
});

it('blocks background or costly work without Start run consent, then runs after approval', async () => {
  const chatId = makeAgentChat();
  const text = 'Research three sources in the background overnight, compare them, write a report and save it as a document.';
  const blocked = context(chatId, text);
  await runToolLoop(blocked);

  expect(generate).not.toHaveBeenCalled();
  expect(getGoal(chatId)).toBeNull();
  expect(blocked.onFinalResponse).toHaveBeenCalledWith(expect.stringContaining('No work has started'));
  expect(blocked.onFinalResponse).toHaveBeenCalledWith(expect.stringContaining('Start run'));

  mockExecuteToolCall.mockImplementation(async (call: { id: string; name: string; arguments: Record<string, unknown> }) => {
    const result = useGoalStore.getState().run(chatId, call.arguments).text;
    return { toolCallId: call.id, name: call.name, content: result, durationMs: 1 };
  });
  generate
    .mockResolvedValueOnce({ fullResponse: '', toolCalls: [{ id: 'g1', name: 'goal', arguments: { action: 'complete', text: 'Report saved and checked', evidence: ['report.md'] } }] })
    .mockResolvedValueOnce({ fullResponse: 'Done.', toolCalls: [] });
  const approved = { ...context(chatId, text), agentConsentApproved: true };
  await runToolLoop(approved);

  expect(generate).toHaveBeenCalledTimes(2);
  expect(getGoal(chatId)).toMatchObject({ status: 'done', managed: true });
  expect(approved.onFinalResponse).toHaveBeenCalledWith('Done.');
});
