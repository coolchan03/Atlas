/**
 * Integration: a tool loop turn records every tool call in the receipt, in order, with the error outcome included.
 * Fakes only the LLM and the tool executor (outside boundaries); the real loop and receipt run.
 */
import { runToolLoop, ToolLoopContext, toolReceiptThisTurn } from '../../../src/services/generationToolLoop';
import {
  registerToolExtension, _clearExtensionsForTesting, ToolExtension,
} from '../../../src/services/tools/extensions';
import type { ToolCall } from '../../../src/services/tools/types';
import { useChatStore } from '../../../src/stores';
import { useToolApprovals } from '../../../src/services/tools/toolApprovals';
import { resetStores } from '../../utils/testHelpers';

jest.mock('../../../src/services/llm');
jest.mock('../../../src/services/litert');
jest.mock('../../../src/services/activeModelService');
jest.mock('../../../src/services/tools', () => ({
  getToolsAsOpenAISchema: jest.fn(() => []),
  executeToolCall: jest.fn(),
}));

const { llmService } = require('../../../src/services/llm');
const { liteRTService } = require('../../../src/services/litert');

jest.mock('../../../src/stores', () => {
  const { useChatStore: realChatStore } = jest.requireActual('../../../src/stores/chatStore');
  const { useAppStore: realAppStore } = jest.requireActual('../../../src/stores/appStore');
  return {
    useChatStore: realChatStore,
    useAppStore: realAppStore,
    useRemoteServerStore: { getState: () => ({ activeServerId: null, activeRemoteTextModelId: null }) },
  };
});

const TOOL = 'mcp_fake_tool';
function fakeExtension(exec: jest.Mock): ToolExtension {
  return {
    id: 'mcp',
    getSystemPromptHint: () => '\n\nMCP tools available: fake',
    parseToolCalls: (text: string): ToolCall[] => {
      const m = /<mcp_call>([\s\S]*?)<\/mcp_call>/.exec(text);
      return m ? [{ id: 'mcp-tc-1', name: m[1].trim(), arguments: {} }] : [];
    },
    stripFromVisibleText: (text: string) => text.replace(/<mcp_call>[\s\S]*?<\/mcp_call>/g, '').trim(),
    canHandle: (name: string) => name === TOOL,
    execute: exec,
    enabledToolCount: () => 1,
  };
}

function makeCtx(): ToolLoopContext {
  const conversationId = useChatStore.getState().createConversation('test-model');
  useToolApprovals.getState().allowForChat(conversationId, TOOL);
  return {
    conversationId,
    messages: [
      { id: 'sys', role: 'system', content: 'You are helpful.', timestamp: 0 },
      { id: 'u1', role: 'user', content: 'Look this up.', timestamp: 1 },
    ],
    enabledToolIds: [],
    isAborted: () => false,
    onThinkingDone: jest.fn(),
    onFinalResponse: jest.fn(),
  };
}

beforeEach(() => {
  resetStores();
  _clearExtensionsForTesting();
  jest.clearAllMocks();
  liteRTService.isModelLoaded.mockReturnValue(false);
  llmService.isModelLoaded.mockReturnValue(true);
  llmService.stopGeneration.mockResolvedValue(undefined);
});

it('records each tool call with its short summary in order', async () => {
  registerToolExtension(fakeExtension(jest.fn().mockResolvedValue({ name: TOOL, content: `Found 4 results.\n${'x'.repeat(400)}`, durationMs: 5 })));
  llmService.generateResponseWithTools
    .mockResolvedValueOnce({ fullResponse: `<mcp_call>${TOOL}</mcp_call>`, toolCalls: [] })
    .mockResolvedValueOnce({ fullResponse: 'Done.', toolCalls: [] });
  await runToolLoop(makeCtx());
  const receipt = toolReceiptThisTurn();
  expect(receipt).toHaveLength(1);
  expect(receipt[0].name).toBe(TOOL);
  expect(receipt[0].status).toBe('ok');
  expect(receipt[0].summary.startsWith('Found 4 results.')).toBe(true);
  expect(receipt[0].summary.length).toBeLessThanOrEqual(160);
});

it('records a throwing tool as an error and starts clean on the next turn', async () => {
  registerToolExtension(fakeExtension(jest.fn().mockRejectedValue(new Error('The server is not connected.'))));
  llmService.generateResponseWithTools
    .mockResolvedValueOnce({ fullResponse: `<mcp_call>${TOOL}</mcp_call>`, toolCalls: [] })
    .mockResolvedValueOnce({ fullResponse: 'It did not work.', toolCalls: [] });
  await runToolLoop(makeCtx());
  expect(toolReceiptThisTurn()).toEqual([{ name: TOOL, status: 'error', summary: 'The server is not connected.' }]);

  llmService.generateResponseWithTools.mockResolvedValueOnce({ fullResponse: 'Plain answer.', toolCalls: [] });
  await runToolLoop(makeCtx());
  expect(toolReceiptThisTurn()).toEqual([]);
});
