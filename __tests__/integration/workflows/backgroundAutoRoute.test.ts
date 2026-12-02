import { useAppStore } from '../../../src/stores/appStore';
import { useSpeedStats, configKey, modelFileStamp } from '../../../src/atlasTools/speed';
import { createDownloadedModel } from '../../utils/factories';
import { recommendBackgroundModel } from '../../../src/study/backgroundAutoRoute';
import { useBackgroundModelNow as switchBackground, scheduleChatModelRestore } from '../../../src/study/backgroundModel';

const mockCrash = new Set<string>();
jest.mock('../../../src/services/loadGuard', () => ({ recoverFromPreviousRun: jest.fn(async () => null), hasRecentModelCrash: (path: string) => mockCrash.has(path) }));
jest.mock('react-native-fs', () => ({ __esModule: true, default: { exists: jest.fn(async () => true) } }));
jest.mock('../../../src/services/activeModelService', () => ({ activeModelService: { checkMemoryForModel: jest.fn(async () => ({ canLoad: true, severity: 'safe', availableMemoryGB: 12, remainingAfterLoadGB: 8 })) } }));
jest.mock('../../../src/atlasTools/models', () => ({ ensureTextModel: jest.fn(async (id: string, _status?: unknown, opts?: { preserveSelection?: boolean }) => {
  const store = require('../../../src/stores/appStore').useAppStore;
  store.setState({ ...(opts?.preserveSelection ? {} : { activeModelId: id }), loadedTextModelId: id });
}) }));
jest.mock('../../../src/services/llm', () => ({ llmService: { isCurrentlyGenerating: () => false } }));
const workload = { promptTokens: 700, outputTokens: 800, contextNeeded: 1756 };
const chat = createDownloadedModel({ id: 'chat', engine: 'llama', fileSize: 1000000000, filePath: '/chat.gguf' });
const fast = createDownloadedModel({ id: 'fast', engine: 'llama', fileSize: 500000000, filePath: '/fast.gguf' });
beforeEach(() => {
  mockCrash.clear();
  useAppStore.setState({ activeModelId: 'chat', loadedTextModelId: 'chat', downloadedModels: [chat, fast] });
  useAppStore.getState().updateSettings({ autoBackgroundModel: true, backgroundModelId: undefined, safeModelLoading: false, inferenceBackend: 'auto', contextLength: 4096, contextMode: 'manual' });
  useSpeedStats.setState({ byConfig: {
    [configKey('chat', 'cpu')]: { decode: 4, prefill: 20, outLen: 600, samples: 4 },
    [configKey('fast', 'cpu')]: { decode: 20, prefill: 150, outLen: 600, samples: 4 },
  }, loadProfiles: Object.fromEntries([chat, fast].map(m => [m.id, { durationMs: 4000, contextLength: 4096, backend: 'cpu', fileStamp: modelFileStamp(m), samples: 1 }])) });
});
it('uses the existing loader and restores the selected chat model', async () => {
  jest.useFakeTimers();
  try {
    expect(await recommendBackgroundModel(workload)).toBe('fast');
    expect(await switchBackground(workload)).toBe(true);
    expect(useAppStore.getState().activeModelId).toBe('chat');
    expect(useAppStore.getState().loadedTextModelId).toBe('fast');
    scheduleChatModelRestore();
    await jest.advanceTimersByTimeAsync(46000);
    expect(useAppStore.getState().loadedTextModelId).toBe('chat');
  } finally { jest.useRealTimers(); }
});
it('does not choose a crashed model or override a manual or safe-mode choice', async () => {
  mockCrash.add('/fast.gguf');
  expect(await recommendBackgroundModel(workload)).toBeNull();
  mockCrash.clear();
  useAppStore.getState().updateSettings({ backgroundModelId: 'chat' });
  expect(await recommendBackgroundModel(workload)).toBeNull();
  useAppStore.getState().updateSettings({ backgroundModelId: undefined, safeModelLoading: true });
  expect(await recommendBackgroundModel(workload)).toBeNull();
});
