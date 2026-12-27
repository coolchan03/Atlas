/**
 * Audit A04: a tool-loop turn tags screen tools with its own chat task id and releases the lease when the turn
 * finishes, or cancels it when the person stopped the turn.
 */
import { runToolLoop, ToolLoopContext } from '../../../src/services/generationToolLoop';
import { useChatStore } from '../../../src/stores';
import { useToolApprovals } from '../../../src/services/tools/toolApprovals';
import { resetStores } from '../../utils/testHelpers';
import type { ToolCall } from '../../../src/services/tools/types';

jest.mock('../../../src/services/llm');
jest.mock('../../../src/services/litert');
jest.mock('../../../src/services/activeModelService');
jest.mock('../../../src/services/tools', () => ({
  getToolsAsOpenAISchema: jest.fn(() => []),
  executeToolCall: jest.fn(),
}));
jest.mock('../../../src/windowsHost/screenTools', () => ({
  ...jest.requireActual('../../../src/windowsHost/screenTools'),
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
const { cancelScreenLease, releaseScreenLease } = require('../../../src/windowsHost/screenTools');

function makeCtx(aborted: () => boolean = () => false): ToolLoopContext & { onFinalResponse: jest.Mock } {
  const conversationId = useChatStore.getState().createConversation('test-model');
  useToolApprovals.getState().allowForChat(conversationId, 'screen_look');
  return {
    conversationId,
    messages: [
      { id: 'sys', role: 'system', content: 'You are helpful.', timestamp: 0 },
      { id: 'u1', role: 'user', content: 'Look at the screen.', timestamp: 1 },
    ],
    enabledToolIds: ['screen_look'],
    isAborted: aborted,
    onThinkingDone: jest.fn(),
    onFinalResponse: jest.fn(),
  };
}

const screenLook: ToolCall = { id: 'tc-screen', name: 'screen_look', arguments: {} };

beforeEach(() => {
  resetStores();
  jest.clearAllMocks();
  liteRTService.isModelLoaded.mockReturnValue(false);
  llmService.isModelLoaded.mockReturnValue(true);
  llmService.stopGeneration.mockResolvedValue(undefined);
  executeToolCall.mockResolvedValue({ toolCallId: 'tc-screen', name: 'screen_look', content: 'Looked.', durationMs: 1 });
});

it('tags screen tools with the chat task id and releases the lease when the turn finishes', async () => {
  llmService.generateResponseWithTools
    .mockResolvedValueOnce({ fullResponse: '', toolCalls: [screenLook] })
    .mockResolvedValueOnce({ fullResponse: 'Done.', toolCalls: [] });
  const ctx = makeCtx();
  await runToolLoop(ctx);
  const call = executeToolCall.mock.calls[0][0] as ToolCall;
  expect(call.context).toMatchObject({ taskId: `chat:${ctx.conversationId}`, conversationId: ctx.conversationId });
  expect(releaseScreenLease).toHaveBeenCalledTimes(1);
  expect(releaseScreenLease).toHaveBeenCalledWith({ taskId: `chat:${ctx.conversationId}` });
  expect(cancelScreenLease).not.toHaveBeenCalled();
});

it('cancels the same task lease when the turn is stopped before it finishes', async () => {
  let stopped = false;
  executeToolCall.mockImplementation(async () => {
    stopped = true;
    return { toolCallId: 'tc-screen', name: 'screen_look', content: 'Looked.', durationMs: 1 };
  });
  llmService.generateResponseWithTools
    .mockResolvedValueOnce({ fullResponse: '', toolCalls: [screenLook] })
    .mockResolvedValueOnce({ fullResponse: 'Done.', toolCalls: [] });
  const ctx = makeCtx(() => stopped);
  await runToolLoop(ctx);
  expect(cancelScreenLease).toHaveBeenCalledTimes(1);
  expect(cancelScreenLease).toHaveBeenCalledWith({ taskId: `chat:${ctx.conversationId}` });
  expect(releaseScreenLease).not.toHaveBeenCalled();
});
