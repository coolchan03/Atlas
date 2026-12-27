/**
 * Goal mode in the tool loop: a plain text answer does not end the turn while a goal is active. The loop adds a nudge and runs
 * another round. The model ends the goal with the goal tool (complete with proof, or blocked with a real reason).
 */
import { runToolLoop, type ToolLoopContext } from '../../../src/services/generationToolLoop';
import { goalContinueMessage, MAX_GOAL_ROUNDS } from '../../../src/goals/goal';
import { useGoalStore } from '../../../src/goals/goalStore';
import { llmService } from '../../../src/services/llm';
import { useToolApprovals } from '../../../src/services/tools/toolApprovals';

const mockAddMessage = jest.fn();
const mockSetStreamingMessage = jest.fn();
jest.mock('../../../src/stores', () => ({
  useChatStore: { getState: () => ({ addMessage: mockAddMessage, setStreamingMessage: mockSetStreamingMessage, setIsThinking: jest.fn() }) },
  useRemoteServerStore: { getState: () => ({ activeServerId: null }) },
  useAppStore: { getState: () => ({ downloadedModels: [], activeModelId: null, settings: {} }) },
}));
jest.mock('../../../src/services/llm', () => ({
  llmService: {
    generateResponseWithTools: jest.fn(),
    supportsToolCalling: jest.fn(() => true),
    stopGeneration: jest.fn().mockResolvedValue(undefined),
    isModelLoaded: jest.fn(() => true),
    generateToolSelection: jest.fn(),
  },
}));
jest.mock('../../../src/services/litert', () => ({
  liteRTService: { isModelLoaded: jest.fn(() => false), prepareConversation: jest.fn(), generateRaw: jest.fn(), getLastBenchmarkStats: jest.fn() },
}));
jest.mock('../../../src/services/providers', () => ({
  providerRegistry: { hasProvider: jest.fn(() => false), getProvider: jest.fn(() => null) },
}));
const mockExecuteToolCall = jest.fn();
jest.mock('../../../src/services/tools', () => ({
  getToolsAsOpenAISchema: () => [{ type: 'function', function: { name: 'goal' } }],
  executeToolCall: (call: Record<string, unknown>) => mockExecuteToolCall(call),
}));
jest.mock('../../../src/services/tools/extensions', () => ({ getToolExtensions: () => [] }));
jest.mock('../../../src/services/litertToolSelector', () => ({ selectRelevantTools: jest.fn() }));

const generate = llmService.generateResponseWithTools as jest.Mock;
const CHAT = 'goal-chat';

function context(): ToolLoopContext {
  return {
    conversationId: CHAT,
    messages: [{ id: 'm1', role: 'user', content: 'Build the site and keep going until it is done', timestamp: 1 } as any],
    enabledToolIds: ['goal'],
    isAborted: () => false,
    onThinkingDone: jest.fn(),
    onFinalResponse: jest.fn(),
    onStream: jest.fn(),
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  generate.mockReset();
  useGoalStore.setState({ goals: {} });
  useToolApprovals.getState().allowForChat(CHAT, 'goal');
  mockExecuteToolCall.mockImplementation(async (call: any) => {
    const text = useGoalStore.getState().run(CHAT, call.arguments).text;
    return { toolCallId: call.id, name: 'goal', content: text, durationMs: 1 };
  });
});

it('continues after a plain answer until the model marks the goal complete', async () => {
  // Start the goal now so it is inside the default time budget while the loop runs.
  const now = Date.now();
  useGoalStore.setState({ goals: { [CHAT]: { text: 'Build the site', status: 'active', note: '', createdAt: now, updatedAt: now, rounds: 0 } } });
  generate
    .mockResolvedValueOnce({ fullResponse: 'I am done for now.', toolCalls: [] })
    .mockResolvedValueOnce({ fullResponse: '', toolCalls: [{ id: 'g1', name: 'goal', arguments: { action: 'complete', text: 'Built and tested' } }] })
    .mockResolvedValueOnce({ fullResponse: 'All done.', toolCalls: [] });
  const ctx = context();
  await runToolLoop(ctx);
  expect(generate).toHaveBeenCalledTimes(3);
  const secondCallMessages = generate.mock.calls[1][0] as Array<{ role: string; content: string }>;
  expect(secondCallMessages.some((m) => m.role === 'user' && m.content.includes('GOAL MODE'))).toBe(true);
  expect(secondCallMessages.some((m) => m.content === goalContinueMessage(useGoalStore.getState().goals[CHAT]) || m.content.includes('Build the site'))).toBe(true);
  expect(useGoalStore.getState().goals[CHAT]).toMatchObject({ status: 'done', note: 'Built and tested' });
  expect(ctx.onFinalResponse).toHaveBeenCalledWith('All done.');
});

it('ends at once when the model marks a real blocker', async () => {
  useGoalStore.setState({ goals: { [CHAT]: { text: 'Fetch my bank data', status: 'active', note: '', createdAt: 1, updatedAt: 1, rounds: 0 } } });
  generate
    .mockResolvedValueOnce({ fullResponse: '', toolCalls: [{ id: 'g1', name: 'goal', arguments: { action: 'blocked', reason: 'Needs the bank password' } }] })
    .mockResolvedValueOnce({ fullResponse: 'I cannot continue without your bank password.', toolCalls: [] });
  const ctx = context();
  await runToolLoop(ctx);
  expect(generate).toHaveBeenCalledTimes(2);
  expect(useGoalStore.getState().goals[CHAT]).toMatchObject({ status: 'blocked', note: 'Needs the bank password' });
  expect(ctx.onFinalResponse).toHaveBeenCalledWith('I cannot continue without your bank password.');
});

it('does not nudge when there is no active goal', async () => {
  generate.mockResolvedValueOnce({ fullResponse: 'Normal answer.', toolCalls: [] });
  await runToolLoop(context());
  expect(generate).toHaveBeenCalledTimes(1);
});

it('stops an active goal at the round cap instead of going over it', async () => {
  useGoalStore.setState({ goals: { [CHAT]: { text: 'Build the site', status: 'active', note: '', createdAt: 1, updatedAt: 1, rounds: MAX_GOAL_ROUNDS } } });
  generate.mockResolvedValueOnce({ fullResponse: 'Still working.', toolCalls: [] });
  await runToolLoop(context());
  expect(generate).toHaveBeenCalledTimes(1);
  expect(useGoalStore.getState().goals[CHAT]).toMatchObject({ status: 'blocked', rounds: MAX_GOAL_ROUNDS });
});
