/**
 * AG02 through the real chat tool loop: a read-only role cannot change files even if the model asks, an action role
 * asks the person before a change runs, runs it once allowed, and saves the receipt; a denied change never runs.
 */
import { answerApprovalPrompt } from '../../helpers/answerApprovalPrompt';
import { resetStores } from '../../utils/testHelpers';
import { getDurableJob } from '../../../src/execution';

jest.mock('../../../src/services/llm');
jest.mock('../../../src/services/litert');
jest.mock('../../../src/services/activeModelService');

// The device boundary for manage_document is stubbed; every other tool (including start_role) runs the real handler.
// One shared jest.fn is kept on globalThis because the handler module can be evaluated in two module graphs here.
jest.mock('../../../src/services/tools/handlers', () => {
  const actual = jest.requireActual('../../../src/services/tools/handlers');
  const g = globalThis as unknown as { __roleToolMock?: jest.Mock };
  if (!g.__roleToolMock) {
    g.__roleToolMock = jest.fn((call: { name: string }) => {
      if (call.name === 'manage_document') return Promise.resolve({ name: 'manage_document', content: 'Saved the note.', durationMs: 0, status: 'ok' });
      return actual.executeToolCall(call);
    });
  }
  return { ...actual, executeToolCall: g.__roleToolMock };
});

const { llmService } = require('../../../src/services/llm');
const { liteRTService } = require('../../../src/services/litert');
const { executeToolCall } = require('../../../src/services/tools/handlers');
const { useRoleRunState } = require('../../../src/roles/roleStore');

jest.mock('../../../src/stores', () => {
  const { useChatStore: realChatStore } = jest.requireActual('../../../src/stores/chatStore');
  const { useAppStore: realAppStore } = jest.requireActual('../../../src/stores/appStore');
  return {
    useChatStore: realChatStore,
    useAppStore: realAppStore,
    useRemoteServerStore: { getState: () => ({ activeServerId: null, activeRemoteTextModelId: null }) },
  };
});

const manageCalls = (): number => executeToolCall.mock.calls.filter((c: [{ name: string }]) => c[0].name === 'manage_document').length;

beforeEach(() => {
  resetStores();
  jest.clearAllMocks();
  liteRTService.isModelLoaded.mockReturnValue(false);
  llmService.isModelLoaded.mockReturnValue(true);
  llmService.stopGeneration.mockResolvedValue(undefined);
});

test('a read-only role cannot change files, even when the model asks for manage_document', async () => {
  llmService.generateResponseWithTools
    .mockResolvedValueOnce({ fullResponse: '', toolCalls: [{ id: 'w1', name: 'manage_document', arguments: { action: 'save', path: 'note.md', content: 'hi' } }] })
    .mockResolvedValueOnce({ fullResponse: 'I cannot change files.', toolCalls: [] })
    .mockResolvedValueOnce({ fullResponse: 'APPROVED', toolCalls: [] });

  const result = await executeToolCall({ name: 'start_role', arguments: { role: 'Reader', tasks: 'Save the note' } });

  expect(result.error).toBeUndefined();
  expect(result.content).toMatch(/Mode: read-only\./);
  expect(result.content).toMatch(/t1 \[done\] Save the note/);
  expect(manageCalls()).toBe(0);
  const secondCall = llmService.generateResponseWithTools.mock.calls[1][0] as Array<{ role: string; content: string }>;
  expect(secondCall.some((m) => m.role === 'tool' && /not enabled for this chat/i.test(m.content))).toBe(true);
});

test('an action role asks the person, runs the approved change, saves a receipt, and is verified by the reviewer', async () => {
  llmService.generateResponseWithTools
    .mockResolvedValueOnce({ fullResponse: '', toolCalls: [{ id: 'w1', name: 'manage_document', arguments: { action: 'save', path: 'note.md', content: 'hi' } }] })
    .mockResolvedValueOnce({ fullResponse: 'Saved the note.', toolCalls: [] })
    .mockResolvedValueOnce({ fullResponse: 'APPROVED', toolCalls: [] });

  const [result] = await Promise.all([
    executeToolCall({ name: 'start_role', arguments: { role: 'Saver', tasks: 'Save the note', mode: 'action', tools: 'manage_document' } }),
    answerApprovalPrompt('once'),
  ]);

  expect(result.error).toBeUndefined();
  expect(result.content).toMatch(/Mode: action\./);
  expect(result.content).toMatch(/t1 \[done\] Save the note/);
  expect(result.content).toMatch(/Result: Saved the note\./);
  expect(result.content).toMatch(/Last tool used: manage_document\./);
  const names = executeToolCall.mock.calls.map((c: [{ name: string }]) => c[0]?.name);
  expect(names).toEqual(['start_role', 'manage_document']);
  expect(manageCalls()).toBe(1);
  const state = useRoleRunState.getState().state;
  expect(state?.receipts).toEqual(expect.arrayContaining([expect.objectContaining({ tool: 'manage_document', risk: 'write', status: 'ok' })]));
  // A01: the role run and its tool call are recorded in the shared durable ledger.
  expect(state?.jobId).toMatch(/^role:/);
  const job = await getDurableJob(state?.jobId as string);
  expect(job?.status).toBe('done');
  expect(job?.steps.some((s) => s.tool === 'manage_document')).toBe(true);
});

test('a denied action does not run and the model is told why', async () => {
  llmService.generateResponseWithTools
    .mockResolvedValueOnce({ fullResponse: '', toolCalls: [{ id: 'w1', name: 'manage_document', arguments: { action: 'save', path: 'note.md', content: 'hi' } }] })
    .mockResolvedValueOnce({ fullResponse: 'I did not save it because you denied it.', toolCalls: [] })
    .mockResolvedValueOnce({ fullResponse: 'APPROVED', toolCalls: [] });

  const [result] = await Promise.all([
    executeToolCall({ name: 'start_role', arguments: { role: 'Saver', tasks: 'Save the note', mode: 'action', tools: 'manage_document' } }),
    answerApprovalPrompt('deny'),
  ]);

  expect(result.content).toMatch(/t1 \[done\] Save the note/);
  expect(result.content).toMatch(/Result: I did not save it because you denied it\./);
  expect(manageCalls()).toBe(0);
  const secondCall = llmService.generateResponseWithTools.mock.calls[1][0] as Array<{ role: string; content: string }>;
  expect(secondCall.some((m) => m.role === 'tool' && /did not allow the "manage_document" tool/i.test(m.content))).toBe(true);
});
