/**
 * A delegate_task call runs helpers through the real chat tool loop. The only fake is the model, so the tool gate,
 * the real calculator, temporary helper chats and cleanup all run as they do in the app.
 */
import { executeToolCall } from '../../../src/services/tools/handlers';
import { resetStores } from '../../utils/testHelpers';

jest.mock('../../../src/services/llm');
jest.mock('../../../src/services/litert');
jest.mock('../../../src/services/activeModelService');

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

const { useChatStore } = require('../../../src/stores/chatStore');

const toolNames = (callIndex: number): string[] =>
  ((llmService.generateResponseWithTools.mock.calls[callIndex][1]?.tools ?? []) as Array<{ function?: { name?: string } }>)
    .map((tool) => tool.function?.name ?? '');

const parentChat = (): string => {
  const id = useChatStore.getState().createConversation('local-model', 'Main chat');
  useChatStore.getState().addMessage(id, { role: 'user', content: 'Please check these.' });
  useChatStore.getState().setConversationTools(id, ['delegate_task', 'calculator', 'web_search', 'save_skill', 'ask_person', 'run_shell']);
  return id;
};

beforeEach(() => {
  resetStores();
  jest.clearAllMocks();
  liteRTService.isModelLoaded.mockReturnValue(false);
  llmService.isModelLoaded.mockReturnValue(true);
  llmService.stopGeneration.mockResolvedValue(undefined);
});

test('a helper runs in its own temporary chat with read-only tools and returns its summary', async () => {
  llmService.generateResponseWithTools
    .mockResolvedValueOnce({
      fullResponse: '',
      toolCalls: [{ id: 'c1', name: 'calculator', arguments: { expression: '2+2' } }],
    })
    .mockResolvedValueOnce({ fullResponse: 'The sum is 4.', toolCalls: [] });
  const parentId = parentChat();

  const result = await executeToolCall({
    name: 'delegate_task',
    arguments: { goal: 'Work out 2+2', context: 'Use the calculator' },
    context: { conversationId: parentId },
  });

  expect(result.error).toBeUndefined();
  expect(result.content).toMatch(/finished 1 of 1/);
  expect(result.content).toContain('Helper 1: Work out 2+2');
  expect(result.content).toContain('The sum is 4.');
  expect(llmService.generateResponseWithTools).toHaveBeenCalledTimes(2);
  const firstCallMessages = llmService.generateResponseWithTools.mock.calls[0][0] as Array<{ role: string; content: string }>;
  expect(firstCallMessages.some((m) => m.role === 'system' && m.content.includes('cannot see the main chat'))).toBe(true);
  expect(firstCallMessages.some((m) => m.role === 'user' && m.content.includes('Use the calculator'))).toBe(true);
  const helperTools = toolNames(0);
  expect(helperTools).toEqual(expect.arrayContaining(['calculator', 'web_search']));
  expect(helperTools).not.toContain('delegate_task');
  expect(helperTools).not.toContain('save_skill');
  expect(helperTools).not.toContain('ask_person');
  expect(helperTools).not.toContain('run_shell');
  const secondCallMessages = llmService.generateResponseWithTools.mock.calls[1][0] as Array<{ role: string; content: string }>;
  expect(secondCallMessages.some((m) => m.role === 'tool' && m.content.includes('4'))).toBe(true);
  const chats = useChatStore.getState().conversations.map((c: { id: string }) => c.id);
  expect(chats).toEqual([parentId]);
  expect(useChatStore.getState().activeConversationId).toBe(parentId);
});

test('several tasks are each given to a helper and all answers come back in order', async () => {
  llmService.generateResponseWithTools
    .mockResolvedValueOnce({ fullResponse: 'First answer.', toolCalls: [] })
    .mockResolvedValueOnce({ fullResponse: 'Second answer.', toolCalls: [] });
  const parentId = parentChat();

  const result = await executeToolCall({
    name: 'delegate_task',
    arguments: { tasks: JSON.stringify([{ goal: 'Answer the first question' }, { goal: 'Answer the second question' }]) },
    context: { conversationId: parentId },
  });

  expect(result.error).toBeUndefined();
  expect(result.content).toContain('finished 2 of 2');
  expect(result.content.indexOf('First answer.')).toBeLessThan(result.content.indexOf('Second answer.'));
  expect(llmService.generateResponseWithTools).toHaveBeenCalledTimes(2);
  expect(useChatStore.getState().conversations).toHaveLength(1);
});

test('a helper that throws is reported as failed while the others still answer', async () => {
  llmService.generateResponseWithTools
    .mockRejectedValueOnce(new Error('No model loaded'))
    .mockResolvedValueOnce({ fullResponse: 'Still answered.', toolCalls: [] });
  const parentId = parentChat();

  const result = await executeToolCall({
    name: 'delegate_task',
    arguments: { tasks: JSON.stringify([{ goal: 'A task that will fail' }, { goal: 'A task that will work' }]) },
    context: { conversationId: parentId },
  });

  expect(result.content).toContain('finished 1 of 2');
  expect(result.content).toContain('Failed: No model loaded');
  expect(result.content).toContain('Still answered.');
  expect(useChatStore.getState().conversations).toHaveLength(1);
});
