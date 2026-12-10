/**
 * A started role runs its tasks through the real chat tool loop. The only fake is the model (llmService), so the
 * step executor, the tool gate, the real calculator tool and the hand-off all run as they do in the app.
 */
import { executeToolCall } from '../../../src/services/tools/handlers';
import { resetStores } from '../../utils/testHelpers';

jest.mock('../../../src/services/llm');
jest.mock('../../../src/services/litert');
jest.mock('../../../src/services/activeModelService');

const { llmService } = require('../../../src/services/llm');
const { liteRTService } = require('../../../src/services/litert');

// The chat stores are pulled in directly, as the other loop integration tests do.
jest.mock('../../../src/stores', () => {
  const { useChatStore: realChatStore } = jest.requireActual('../../../src/stores/chatStore');
  const { useAppStore: realAppStore } = jest.requireActual('../../../src/stores/appStore');
  return {
    useChatStore: realChatStore,
    useAppStore: realAppStore,
    useRemoteServerStore: { getState: () => ({ activeServerId: null, activeRemoteTextModelId: null }) },
  };
});

beforeEach(() => {
  resetStores();
  jest.clearAllMocks();
  liteRTService.isModelLoaded.mockReturnValue(false);
  llmService.isModelLoaded.mockReturnValue(true);
  llmService.stopGeneration.mockResolvedValue(undefined);
});

test('a started role completes its task through the model and the calculator tool', async () => {
  llmService.generateResponseWithTools
    .mockResolvedValueOnce({
      fullResponse: '',
      toolCalls: [{ id: 'c1', name: 'calculator', arguments: { expression: '2+2' } }],
    })
    .mockResolvedValueOnce({ fullResponse: 'The sum is 4.', toolCalls: [] })
    .mockResolvedValueOnce({ fullResponse: 'APPROVED', toolCalls: [] });

  const result = await executeToolCall({
    name: 'start_role',
    arguments: { role: 'Maths helper', tasks: 'Work out 2+2' },
  });

  expect(result.error).toBeUndefined();
  expect(result.content).toMatch(/Role Maths helper: not running\./);
  expect(result.content).toMatch(/t1 \[done\] Work out 2\+2/);
  expect(result.content).toMatch(/Result: The sum is 4\./);
  // The step's turn really ran: the model was called twice, and the second call saw the calculator's answer.
  expect(llmService.generateResponseWithTools).toHaveBeenCalledTimes(3);
  const secondCall = llmService.generateResponseWithTools.mock.calls[1][0] as Array<{ role: string; content: string }>;
  expect(secondCall.some((m) => m.role === 'tool' && m.content.includes('4'))).toBe(true);
});

test('a step that calls needs_person waits for the person, then the answer goes into the next turn', async () => {
  llmService.generateResponseWithTools
    .mockResolvedValueOnce({
      fullResponse: '',
      toolCalls: [{ id: 'q1', name: 'needs_person', arguments: { question: 'Which file?' } }],
    })
    .mockResolvedValueOnce({ fullResponse: 'Summary written.', toolCalls: [] })
    .mockResolvedValueOnce({ fullResponse: 'APPROVED', toolCalls: [] });

  const started = await executeToolCall({ name: 'start_role', arguments: { tasks: 'Summarise the notes' } });
  expect(started.content).toMatch(/t1 \[waiting\] Summarise the notes \(asks: Which file\?\)/);
  // The turn ended at the question: the model was not called again.
  expect(llmService.generateResponseWithTools).toHaveBeenCalledTimes(1);

  const answered = await executeToolCall({ name: 'answer_role', arguments: { task: 't1', answer: 'notes.txt' } });
  expect(answered.content).toMatch(/t1 \[done\] Summarise the notes/);
  expect(answered.content).toMatch(/Result: Summary written\./);
  const resumed = llmService.generateResponseWithTools.mock.calls[1][0] as Array<{ role: string; content: string }>;
  expect(resumed.some((m) => m.role === 'user' && m.content.includes('notes.txt'))).toBe(true);
});

test('a result the reviewer does not approve is a failed try, not a finished task', async () => {
  llmService.generateResponseWithTools
    .mockResolvedValueOnce({ fullResponse: 'Two items.', toolCalls: [] })
    .mockResolvedValueOnce({ fullResponse: 'REVISE: the list leaves out the third item', toolCalls: [] })
    // The task is tried again after a rejection; every later reply is the same rejection.
    .mockResolvedValue({ fullResponse: 'REVISE: the list leaves out the third item', toolCalls: [] });

  const result = await executeToolCall({ name: 'start_role', arguments: { tasks: 'List three items' } });

  expect(result.content).toMatch(/t1 \[failed\] List three items \(Not approved: the list leaves out the third item\)/);
  expect(result.content).not.toMatch(/\[done\]/);
});
