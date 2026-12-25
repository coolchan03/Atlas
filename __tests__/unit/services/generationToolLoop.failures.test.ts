/**
 * AG-012 loop tests: tool failures get distinct outcome classes in the model prompt, failing calls are capped,
 * reported-success-only writes are unverified, and the final reply cannot claim completion after a failure.
 */
import { runToolLoop, ToolLoopContext, toolOutcomesThisTurn } from '../../../src/services/generationToolLoop';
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

const { llmService } = require('../../../src/services/llm');
const { liteRTService } = require('../../../src/services/litert');
const { executeToolCall } = require('../../../src/services/tools');

jest.mock('../../../src/stores', () => {
  const { useChatStore: realChatStore } = jest.requireActual('../../../src/stores/chatStore');
  const { useAppStore: realAppStore } = jest.requireActual('../../../src/stores/appStore');
  return {
    useChatStore: realChatStore,
    useAppStore: realAppStore,
    useRemoteServerStore: { getState: () => ({ activeServerId: null, activeRemoteTextModelId: null }) },
  };
});

function makeCtx(enabledToolIds: string[]): ToolLoopContext & { onFinalResponse: jest.Mock } {
  const conversationId = useChatStore.getState().createConversation('test-model');
  for (const tool of enabledToolIds) useToolApprovals.getState().allowForChat(conversationId, tool);
  return {
    conversationId,
    messages: [
      { id: 'sys', role: 'system', content: 'You are helpful.', timestamp: 0 },
      { id: 'u1', role: 'user', content: 'Please do the task.', timestamp: 1 },
    ],
    enabledToolIds,
    isAborted: () => false,
    onThinkingDone: jest.fn(),
    onFinalResponse: jest.fn(),
  };
}

const toolCall = (name: string, args: Record<string, unknown>): ToolCall => ({ id: `tc-${name}`, name, arguments: args });

function toolMessagesSentToModel(callIndex: number): Array<{ role: string; content: string }> {
  const messages = llmService.generateResponseWithTools.mock.calls[callIndex][0] as Array<{ role: string; content: string }>;
  return messages.filter((message) => message.role === 'tool');
}

beforeEach(() => {
  resetStores();
  jest.clearAllMocks();
  liteRTService.isModelLoaded.mockReturnValue(false);
  llmService.isModelLoaded.mockReturnValue(true);
  llmService.stopGeneration.mockResolvedValue(undefined);
});

describe('tool failure outcomes in the generation loop', () => {
  it('reports a disabled tool as tool_disabled and blocks a false completion claim', async () => {
    executeToolCall.mockResolvedValue({ name: 'write_file', content: 'should not run', durationMs: 1 });
    llmService.generateResponseWithTools
      .mockResolvedValueOnce({ fullResponse: '', toolCalls: [toolCall('write_file', { path: 'C:/Books/a.txt', content: 'x' })] })
      .mockResolvedValueOnce({ fullResponse: 'Done. I saved the file.', toolCalls: [] });
    const ctx = makeCtx(['web_search']);
    await runToolLoop(ctx);
    expect(executeToolCall).not.toHaveBeenCalled();
    expect(toolOutcomesThisTurn()).toContain('tool_disabled');
    const firstResult = toolMessagesSentToModel(1)[0];
    expect(firstResult.content).toMatch(/outcome: tool_disabled/);
    expect(firstResult.content).toMatch(/do not assume it succeeded/);
    expect(firstResult.content).toMatch(/Inspect the error/);
    const answer = ctx.onFinalResponse.mock.calls[0][0] as string;
    expect(answer).toMatch(/Honesty check/);
    expect(answer).toMatch(/tool disabled/);
  });

  it.each([
    ['permission_denied', 'The person did not allow the "web_search" tool, so it was not run.'],
    ['timed_out', 'request timed out'],
    ['not_found', 'File not found: report.md'],
    ['failed', 'Unexpected failure while reading.'],
  ])('classifies %s in the next prompt so the model can inspect the error', async (outcome, message) => {
    executeToolCall.mockRejectedValue(new Error(message));
    llmService.generateResponseWithTools
      .mockResolvedValueOnce({ fullResponse: '', toolCalls: [toolCall('web_search', { query: 'vat rate' })] })
      .mockResolvedValueOnce({ fullResponse: 'I could not finish because the call failed.', toolCalls: [] });
    const ctx = makeCtx(['web_search']);
    await runToolLoop(ctx);
    expect(executeToolCall).toHaveBeenCalledTimes(1);
    expect(toolMessagesSentToModel(1)[0].content).toMatch(new RegExp(`outcome: ${outcome}`));
    const answer = ctx.onFinalResponse.mock.calls[0][0] as string;
    expect(answer).toMatch(/could not finish/);
    expect(answer).not.toMatch(/Honesty check/);
  });

  it('caps retries of the same failing call and tells the model not to repeat it', async () => {
    executeToolCall.mockImplementation(async (call: ToolCall) => {
      if (call.name === 'library_search') throw new Error('The search index is not available.');
      return { name: call.name, content: '2', durationMs: 1 };
    });
    const failing = toolCall('library_search', { query: 'vat rate' });
    const other = (expression: string, id: string): ToolCall => ({ id, name: 'calculator', arguments: { expression } });
    llmService.generateResponseWithTools
      .mockResolvedValueOnce({ fullResponse: '', toolCalls: [failing, other('1+1', 'calc-1')] })
      .mockResolvedValueOnce({ fullResponse: '', toolCalls: [{ ...failing, id: 'tc-2' }, other('2+2', 'calc-2')] })
      .mockResolvedValueOnce({ fullResponse: '', toolCalls: [{ ...failing, id: 'tc-3' }, other('3+3', 'calc-3')] })
      .mockResolvedValueOnce({ fullResponse: 'The search is done.', toolCalls: [] });
    const ctx = makeCtx(['library_search', 'calculator']);
    await runToolLoop(ctx);
    const calls = executeToolCall.mock.calls as Array<[ToolCall]>;
    const libraryCalls = calls.map((call) => call[0]).filter((call) => call.name === 'library_search');
    const calculatorCalls = calls.map((call) => call[0]).filter((call) => call.name === 'calculator');
    expect(libraryCalls).toHaveLength(2);
    expect(calculatorCalls).toHaveLength(3);
    const results = toolMessagesSentToModel(3).filter((message) => message.content.includes('library_search'));
    expect(results.length).toBeGreaterThanOrEqual(3);
    expect(results[2].content).toMatch(/already failed 2 times/);
    expect(results[2].content).toMatch(/not run again/);
    expect(ctx.onFinalResponse.mock.calls[0][0] as string).toMatch(/Honesty check/);
  });

  it('marks a reported-success-only file write as unverified, not complete', async () => {
    executeToolCall.mockResolvedValue({ name: 'write_file', content: 'Saved C:/Books/a.txt.', durationMs: 1 });
    llmService.generateResponseWithTools
      .mockResolvedValueOnce({ fullResponse: '', toolCalls: [toolCall('write_file', { path: 'C:/Books/a.txt', content: 'x' })] })
      .mockResolvedValueOnce({ fullResponse: 'Done, the file is saved.', toolCalls: [] });
    const ctx = makeCtx(['write_file']);
    await runToolLoop(ctx);
    expect(executeToolCall).toHaveBeenCalledTimes(1);
    expect(toolOutcomesThisTurn()).toContain('unverified');
    expect(toolMessagesSentToModel(1)[0].content).toMatch(/Outcome: unverified/);
    const answer = ctx.onFinalResponse.mock.calls[0][0] as string;
    expect(answer).toMatch(/Honesty check/);
    expect(answer).toMatch(/unverified/);
  });

  it('does not add an honesty note after a successful read answer', async () => {
    executeToolCall.mockResolvedValue({ name: 'web_search', content: 'VAT is 23 percent.', durationMs: 1 });
    llmService.generateResponseWithTools
      .mockResolvedValueOnce({ fullResponse: '', toolCalls: [toolCall('web_search', { query: 'vat rate' })] })
      .mockResolvedValueOnce({ fullResponse: 'The standard VAT rate is 23 percent.', toolCalls: [] });
    const ctx = makeCtx(['web_search']);
    await runToolLoop(ctx);
    expect(ctx.onFinalResponse).toHaveBeenCalledWith('The standard VAT rate is 23 percent.');
  });
});
