/**
 * Integration: a built-in tool call whose arguments do not match the tool's parameters is not run by the tool loop.
 * The model is told which argument is wrong, and a call that matches still runs.
 */
import { runToolLoop, ToolLoopContext } from '../../../src/services/generationToolLoop';
import { useChatStore } from '../../../src/stores';
import { resetStores } from '../../utils/testHelpers';

jest.mock('../../../src/services/llm');
jest.mock('../../../src/services/litert');
jest.mock('../../../src/services/activeModelService');

const { llmService } = require('../../../src/services/llm');
const { liteRTService } = require('../../../src/services/litert');

jest.mock('../../../src/services/tools', () => ({
  getToolsAsOpenAISchema: jest.fn(() => []),
  executeToolCall: jest.fn().mockResolvedValue({ name: 'calculator', content: '4', durationMs: 1 }),
}));

jest.mock('../../../src/stores', () => {
  const { useChatStore: realChatStore } = jest.requireActual('../../../src/stores/chatStore');
  const { useAppStore: realAppStore } = jest.requireActual('../../../src/stores/appStore');
  return {
    useChatStore: realChatStore,
    useAppStore: realAppStore,
    useRemoteServerStore: {
      getState: () => ({ activeServerId: null, activeRemoteTextModelId: null }),
    },
  };
});

const { executeToolCall } = require('../../../src/services/tools');

function makeCtx(): ToolLoopContext {
  const conversationId = useChatStore.getState().createConversation('test-model');
  return {
    conversationId,
    messages: [
      { id: 'sys', role: 'system', content: 'You are helpful.', timestamp: 0 },
      { id: 'u1', role: 'user', content: 'What is 2 plus 2?', timestamp: 1 },
    ],
    enabledToolIds: ['calculator'],
    isAborted: () => false,
    onThinkingDone: jest.fn(),
    onFinalResponse: jest.fn(),
  };
}

describe('tool call schema check in the tool loop', () => {
  beforeEach(() => {
    resetStores();
    jest.clearAllMocks();
    liteRTService.isModelLoaded.mockReturnValue(false);
    llmService.isModelLoaded.mockReturnValue(true);
    llmService.stopGeneration.mockResolvedValue(undefined);
  });

  it('does not run a call missing a required argument, and tells the model which one', async () => {
    llmService.generateResponseWithTools
      .mockResolvedValueOnce({ fullResponse: '', toolCalls: [{ id: 'c1', name: 'calculator', arguments: {} }] })
      .mockResolvedValueOnce({ fullResponse: 'Done.', toolCalls: [] });

    await runToolLoop(makeCtx());

    expect(executeToolCall).not.toHaveBeenCalled();
    const retryPrompt = JSON.stringify(llmService.generateResponseWithTools.mock.calls[1][0]);
    expect(retryPrompt).toContain('was not run');
    expect(retryPrompt).toContain('$.expression: required');
  });

  it('runs the same tool once its required argument is given', async () => {
    llmService.generateResponseWithTools
      .mockResolvedValueOnce({ fullResponse: '', toolCalls: [{ id: 'c2', name: 'calculator', arguments: { expression: '2 + 2' } }] })
      .mockResolvedValueOnce({ fullResponse: 'Four.', toolCalls: [] });

    await runToolLoop(makeCtx());

    expect(executeToolCall).toHaveBeenCalledWith(expect.objectContaining({ name: 'calculator', arguments: { expression: '2 + 2' } }));
  });
});
