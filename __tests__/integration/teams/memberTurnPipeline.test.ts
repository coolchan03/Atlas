/**
 * AG05: a team member turn runs through the shared chat tool loop (runToolLoop). The only fake is the model, so native
 * schemas, schema checks, the real calculator tool, the gate and receipts all run as they do in a normal chat.
 */
import { runNativeMemberTurn } from '../../../src/teams/nativeMemberTurn';
import { createRunJournal } from '../../../src/teams/journal';
import { resetStores } from '../../utils/testHelpers';
import type { TeamMember } from '../../../src/teams/types';

jest.mock('../../../src/services/llm');
jest.mock('../../../src/services/litert');
jest.mock('../../../src/services/activeModelService');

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

const member = (over: Partial<TeamMember> = {}): TeamMember => ({ id: 'm1', name: 'Worker', rolePrompt: 'work', tools: ['calculator'], ...over });

beforeEach(() => {
  resetStores();
  jest.clearAllMocks();
  liteRTService.isModelLoaded.mockReturnValue(false);
  llmService.isModelLoaded.mockReturnValue(true);
  llmService.stopGeneration.mockResolvedValue(undefined);
});

test('runs several native tool calls in one member turn and saves a receipt for each', async () => {
  llmService.generateResponseWithTools
    .mockResolvedValueOnce({ fullResponse: '', toolCalls: [{ id: 'c1', name: 'calculator', arguments: { expression: '2+2' } }] })
    .mockResolvedValueOnce({ fullResponse: '', toolCalls: [{ id: 'c2', name: 'calculator', arguments: { expression: '3+3' } }] })
    .mockResolvedValueOnce({ fullResponse: 'Total is 10.', toolCalls: [] });
  const journal = createRunJournal();
  const text = await runNativeMemberTurn(member(), 'Add 2+2 and 3+3.', { system: 'You are a worker.', stepKey: 'm1:turn-1', journal });

  expect(text).toBe('Total is 10.');
  expect(llmService.generateResponseWithTools).toHaveBeenCalledTimes(3);
  const receipts = journal.turnReceipts('m1:turn-1:');
  expect(receipts).toHaveLength(2);
  expect(receipts[0]).toMatchObject({ memberId: 'm1', tool: 'calculator', risk: 'read', status: 'ok' });
  expect(receipts[0].resultPreview).toContain('4');
  expect(receipts[1].resultPreview).toContain('6');
  const secondCall = llmService.generateResponseWithTools.mock.calls[1][0] as Array<{ role: string; content: string }>;
  expect(secondCall.some((m) => m.role === 'tool' && m.content.includes('4'))).toBe(true);
});

test('enforces the member step budget and stops with a clear error', async () => {
  llmService.generateResponseWithTools
    .mockResolvedValueOnce({ fullResponse: '', toolCalls: [{ id: 'c1', name: 'calculator', arguments: { expression: '1+1' } }] })
    .mockResolvedValue({ fullResponse: 'Done.', toolCalls: [] });
  const journal = createRunJournal();
  await expect(runNativeMemberTurn(member({ scope: { budget: { maxSteps: 1, maxSeconds: 60 } } }), 'Do math.', { system: 's', stepKey: 'm1:turn-2', journal }))
    .rejects.toThrow(/reached its tool budget/);
  expect(journal.turnReceipts('m1:turn-2:')).toHaveLength(1);
});

test('does not repeat an action after restart when a receipt shows it already ran', async () => {
  const journal = createRunJournal();
  journal.recordReceipt({
    id: 'r', key: 'm1:turn-3:1:manage_document:a', memberId: 'm1', tool: 'manage_document', argsHash: 'a',
    risk: 'write', status: 'ok', at: '2026-01-01T00:00:00.000Z', resultPreview: 'Saved.',
  });
  await expect(runNativeMemberTurn(member({ tools: ['manage_document'] }), 'Save it.', { system: 's', stepKey: 'm1:turn-3', journal }))
    .rejects.toThrow(/already ran manage_document/);
  expect(llmService.generateResponseWithTools).not.toHaveBeenCalled();
});

test('offers only scoped tools to the model: a network tool without permission is not enabled', async () => {
  llmService.generateResponseWithTools.mockResolvedValueOnce({ fullResponse: 'I did not go online.', toolCalls: [] });
  const text = await runNativeMemberTurn(member({ tools: ['calculator', 'web_search'] }), 'Look online.', { system: 's', stepKey: 'm1:turn-4' });
  expect(text).toBe('I did not go online.');
  const opts = llmService.generateResponseWithTools.mock.calls[0][1] as { tools?: unknown };
  expect(JSON.stringify(opts.tools ?? opts)).not.toContain('"web_search"');

  llmService.generateResponseWithTools.mockResolvedValueOnce({ fullResponse: 'Calculated.', toolCalls: [] });
  await runNativeMemberTurn(member({ tools: ['calculator', 'web_search'], scope: { files: ['allowed.md'], budget: { maxSteps: 2, maxSeconds: 30 } } }), 'Calculate it.', { system: 's', stepKey: 'm1:turn-5' });
  const allowedOpts = llmService.generateResponseWithTools.mock.calls[1][1] as { tools?: unknown };
  const allowedJson = JSON.stringify(allowedOpts.tools ?? allowedOpts);
  expect(allowedJson).toContain('"calculator"');
  expect(allowedJson).not.toContain('"web_search"');
});
