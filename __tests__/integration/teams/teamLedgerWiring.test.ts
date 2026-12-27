/**
 * A01: a team run and its member tool calls are recorded in the one shared durable execution ledger.
 * The only fakes are the model service and the device boundary, as in memberTurnPipeline.test.ts.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LEDGER_STORAGE_KEY, executionLedger, getDurableJob, listDurableJobs } from '../../../src/execution';
import { runTeamInProject } from '../../../src/teams/runner';
import { useTeamStore } from '../../../src/teams/store';
import type { Team } from '../../../src/teams/types';
import { useAppStore } from '../../../src/stores/appStore';
import { createDownloadedModel } from '../../utils/factories';
import { resetStores } from '../../utils/testHelpers';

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

const now = '2026-12-23T00:00:00.000Z';
const team: Team = {
  id: 'team-a01', name: 'Ledger Team', roundLimit: 1, mode: 'review', memberToolsAllowed: true,
  members: [
    { id: 'm1', name: 'Writer', rolePrompt: 'Write the answer.', tools: ['calculator'] },
    { id: 'm2', name: 'Checker', rolePrompt: 'Check the answer.', tools: [] },
  ],
  checks: [], createdAt: now, updatedAt: now,
};

beforeEach(async () => {
  resetStores();
  jest.clearAllMocks();
  await AsyncStorage.removeItem(LEDGER_STORAGE_KEY);
  await executionLedger.reload();
  liteRTService.isModelLoaded.mockReturnValue(false);
  llmService.isModelLoaded.mockReturnValue(true);
  llmService.stopGeneration.mockResolvedValue(undefined);
  llmService.generateResponse.mockResolvedValue(JSON.stringify({ resolved: [], findings: [] }));
  const model = createDownloadedModel({ id: 'local-1', engine: 'llama' });
  useAppStore.setState({ downloadedModels: [model], activeModelId: 'local-1', lastTextModelId: 'local-1' });
  useTeamStore.setState({ teams: [team], runs: {} });
});

it('writes a team run, its tool call and its final result to the shared ledger', async () => {
  llmService.generateResponseWithTools
    .mockResolvedValueOnce({ fullResponse: '', toolCalls: [{ id: 'c1', name: 'calculator', arguments: { expression: '2+2' } }] })
    .mockResolvedValueOnce({ fullResponse: 'The answer is 4.', toolCalls: [] })
    .mockResolvedValueOnce({ fullResponse: 'APPROVED', toolCalls: [] });
  llmService.generateResponseWithTools.mockResolvedValue({ fullResponse: 'APPROVED', toolCalls: [] });

  const record = await runTeamInProject('team-a01', 'Add 2+2.');
  expect(record.jobId).toMatch(/^team:team-a01:/);
  expect(record.receipts?.some((r) => r.tool === 'calculator')).toBe(true);

  const job = await getDurableJob(record.jobId as string);
  expect(job?.kind).toBe('team');
  expect(job?.title).toBe('Team: Ledger Team');
  expect(job?.status).toBe('done');
  expect(job?.steps.some((s) => s.tool === 'calculator')).toBe(true);
  expect(job?.checkpoint?.stepsDone).toBeGreaterThan(0);
});

it('does not start a team run or call the model when the durable ledger cannot save the job', async () => {
  const setItem = AsyncStorage.setItem as jest.Mock;
  const original = setItem.getMockImplementation();
  setItem.mockRejectedValue(new Error('QuotaExceededError'));
  try {
    await expect(runTeamInProject('team-a01', 'Add 2+2.')).rejects.toThrow(/not started because the durable ledger is unavailable/);
    expect(llmService.generateResponseWithTools).not.toHaveBeenCalled();
    expect(await listDurableJobs({ kind: 'team' })).toEqual([]);
  } finally {
    if (original) setItem.mockImplementation(original);
  }
});
