/** Teach the AI passes independent per-role thinking options through to generation and fails closed when unsupported. */
import { installRealSqlite } from '../../harness/sqliteFake';

const captured: Array<{ system: string; options: Record<string, unknown> | undefined }> = [];
let mockSupportsThinking = true;

jest.mock('../../../src/services/llm', () => ({
  llmService: {
    isModelLoaded: () => true,
    isCurrentlyGenerating: () => false,
    getPerformanceSettings: () => ({ contextLength: 8192 }),
    supportsThinking: () => mockSupportsThinking,
    generateResponse: async (messages: Array<{ role: string; content: string }>, options?: Record<string, unknown>) => {
      captured.push({ system: messages[0].content, options });
      return 'ok';
    },
  },
}));
jest.mock('../../../src/services/activeModelService', () => ({ activeModelService: { loadTextModel: jest.fn() } }));
jest.mock('../../../src/services/litert', () => ({ liteRTService: { isModelLoaded: () => false } }));
jest.mock('../../../src/atlasTools/models', () => ({ ensureTextModel: jest.fn(async () => undefined) }));

function load() {
  installRealSqlite();
  const shared = require('../../../src/learning/engineShared');
  shared.ctl.baseModel = 'base-model';
  shared.ctl.stopRequested = false;
  shared.ctl.roleModels = { learner: 'base-model', judge: 'base-model', manager: 'base-model' };
  shared.ctl.roleThinking = {
    learner: { effort: 'off', budgetTokens: 1024 },
    judge: { effort: 'high', budgetTokens: 2048 },
    manager: { effort: 'medium', budgetTokens: 1500 },
  };
  return shared;
}

beforeEach(() => {
  captured.length = 0;
  mockSupportsThinking = true;
});

it('sends each role its own effort and token budget', async () => {
  const { ask } = load();
  await ask('SYS learner', 'USER learner', 'learner');
  await ask('SYS judge', 'USER judge', 'judge');
  await ask('SYS manager', 'USER manager', 'manager');
  expect(captured.map((call) => call.options)).toEqual([
    { disableThinking: true },
    { disableThinking: false, maxTokens: 2048, reasoningEffort: 'high', thinkingBudget: 2048 },
    { disableThinking: false, maxTokens: 1500, reasoningEffort: 'medium', thinkingBudget: 1500 },
  ]);
});

it('syncs the saved config into the running cycle for each role independently', () => {
  const shared = load();
  shared.syncRoleConfig({
    topic: 'Tides', projectId: '', mode: 'keep', bankSize: 1, reportsPerJudge: 1, judgesPerManager: 1,
    useLibrary: true, useWeb: false, continuous: false,
    learnerThinking: { effort: 'low', budgetTokens: 512 },
    judgeThinking: { effort: 'high', budgetTokens: 2048 },
    managerThinking: { effort: 'off', budgetTokens: 128 },
  });
  expect(shared.ctl.roleThinking).toEqual({
    learner: { effort: 'low', budgetTokens: 512 },
    judge: { effort: 'high', budgetTokens: 2048 },
    manager: { effort: 'off', budgetTokens: 128 },
  });
});

it('fails closed to thinking off when the loaded model does not support it', async () => {
  mockSupportsThinking = false;
  const { ask } = load();
  await ask('SYS judge', 'USER judge', 'judge');
  expect(captured[0].options).toEqual({ disableThinking: true });
});
