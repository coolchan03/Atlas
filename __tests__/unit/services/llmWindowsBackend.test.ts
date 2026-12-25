// Windows app: the bundled llama-server manager owns CUDA/Vulkan/CPU fallback.
jest.mock('../../../src/stores/encryptedChatStorage', () => ({ encryptedChatStorage: {
  getItem: jest.fn(async () => null), setItem: jest.fn(async () => undefined), removeItem: jest.fn(async () => undefined),
} }));
import { initLlama } from 'llama.rn';
import { Platform } from 'react-native';
import RNFS from 'react-native-fs';
import { llmService } from '../../../src/services/llm';
import { vulkanEngine } from '../../../src/services/vulkanEngine';
import { shouldDisableMmap } from '../../../src/services/llmHelpers';
import { useAppStore } from '../../../src/stores/appStore';
import { createMockLlamaContext, resetStores } from '../../utils/testHelpers';

const native = initLlama as jest.MockedFunction<typeof initLlama>;
const fs = RNFS as jest.Mocked<typeof RNFS>;
const initialPlatform = Platform.OS;
let previousHost: unknown;

beforeAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' }); });
afterAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, value: initialPlatform }); });

beforeEach(() => {
  previousHost = (globalThis as { atlasHost?: unknown }).atlasHost;
  (globalThis as { atlasHost?: unknown }).atlasHost = { kind: 'electron', platform: 'win32' };
  jest.restoreAllMocks();
  jest.clearAllMocks();
  resetStores();
  (llmService as any).context = null;
  (llmService as any).vulkanLoaded = false;
  (llmService as any).currentModelPath = null;
  (llmService as any).vulkanFallbackReason = null;
  (llmService as any).contextMutexPromise = Promise.resolve();
  (llmService as any).isGenerating = false;
  (llmService as any).activeCompletionPromise = null;
  fs.exists.mockResolvedValue(true);
  fs.stat.mockResolvedValue({ size: 1000000, isFile: () => true } as any);
  useAppStore.setState({ settings: {
    ...useAppStore.getState().settings, inferenceBackend: 'auto', gpuLayers: 99,
    contextLength: 2048, flashAttn: true, cacheType: 'q8_0',
  } });
});

afterEach(() => {
  if (previousHost === undefined) delete (globalThis as { atlasHost?: unknown }).atlasHost;
  else (globalThis as { atlasHost?: unknown }).atlasHost = previousHost;
});

it('keeps mmap on Windows for Q4_0 files, where Android would turn it off', () => {
  expect(shouldDisableMmap('/atlas/files/models/small-Q4_0.gguf')).toBe(false);
  delete (globalThis as { atlasHost?: unknown }).atlasHost;
  expect(shouldDisableMmap('/models/small-Q4_0.gguf')).toBe(true);
});

it('Automatic on Windows asks llama-server for GPU layers and lets it fall back to CPU', async () => {
  const acceleration = jest.spyOn(require('../../../src/services/hardware').hardwareService, 'getAccelerationCapability');
  const vulkanLoad = jest.spyOn(vulkanEngine, 'loadModel');
  native.mockResolvedValue(createMockLlamaContext({ gpu: false, reasonNoGPU: 'Running on the CPU.' }) as any);

  await llmService.loadModel('/atlas/files/models/small-Q4_0.gguf');

  expect(acceleration).not.toHaveBeenCalled();
  expect(vulkanLoad).not.toHaveBeenCalled();
  expect(native).toHaveBeenCalledTimes(1);
  const params = (native as jest.Mock).mock.calls[0][0];
  expect(params.n_gpu_layers).toBe(99);
  expect(params.use_mmap).toBe(true);
  expect(llmService.isModelLoaded()).toBe(true);
});

it('the Windows GPU setting uses llama-server instead of the Android Vulkan engine', async () => {
  const runtime = jest.spyOn(vulkanEngine, 'runtimeStatus');
  const vulkanLoad = jest.spyOn(vulkanEngine, 'loadModel');
  native.mockResolvedValue(createMockLlamaContext({ gpu: true, devices: ['Vulkan0: Test GPU'] }) as any);
  useAppStore.setState({ settings: {
    ...useAppStore.getState().settings, inferenceBackend: 'vulkan', gpuLayers: 99,
  } });

  await llmService.loadModel('/atlas/files/models/small-Q4_0.gguf');

  expect(runtime).not.toHaveBeenCalled();
  expect(vulkanLoad).not.toHaveBeenCalled();
  expect(native).toHaveBeenCalledTimes(1);
  expect((native as jest.Mock).mock.calls[0][0].n_gpu_layers).toBe(99);
  expect(llmService.isModelLoaded()).toBe(true);
});
