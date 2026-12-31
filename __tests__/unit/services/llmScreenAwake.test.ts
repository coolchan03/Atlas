/**
 * A native completion keeps the screen on for its whole run, whichever feature asked for it (chat compression writes its
 * summary through generateWithMaxTokens and used to leave the screen free to sleep).
 */
jest.mock('../../../src/stores/encryptedChatStorage', () => ({ encryptedChatStorage: {
  getItem: jest.fn(async () => null), setItem: jest.fn(async () => undefined), removeItem: jest.fn(async () => undefined),
} }));
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeModules, Platform } from 'react-native';
import { initLlama } from 'llama.rn';
import RNFS from 'react-native-fs';
import { llmService } from '../../../src/services/llm';
import { useAppStore } from '../../../src/stores/appStore';
import { __resetLoadGuardForTests } from '../../../src/services/loadGuard';
import { resetStores, createMockLlamaContext } from '../../utils/testHelpers';

const mockedInitLlama = initLlama as jest.MockedFunction<typeof initLlama>;
const mockedRNFS = RNFS as jest.Mocked<typeof RNFS>;
const MODEL = '/models/test.gguf';

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('the screen during a native completion', () => {
  const originalOS = Platform.OS;
  afterEach(() => { (Platform as { OS: string }).OS = originalOS; });

  it('stays on while a summary is written and may sleep again afterwards', async () => {
    jest.clearAllMocks();
    mockedRNFS.stat.mockResolvedValue({ size: 1_000_000, isFile: () => true } as any);
    mockedRNFS.exists.mockResolvedValue(true);
    resetStores();
    __resetLoadGuardForTests();
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
    (AsyncStorage.setItem as jest.Mock).mockResolvedValue(undefined);
    useAppStore.setState({ settings: { ...useAppStore.getState().settings, inferenceBackend: 'cpu', useMtp: false, safeModelLoading: false } });
    (Platform as { OS: string }).OS = 'android';
    const device: Record<string, jest.Mock> = { setKeepScreenOn: jest.fn(async () => undefined), setAiWorkActive: jest.fn(async () => undefined) };
    (NativeModules as Record<string, unknown>).AtlasDevice = device;
    require('../../../src/atlasTools/runtimePower').__setScreenGraceForTests(0);

    const ctx = createMockLlamaContext();
    mockedInitLlama.mockResolvedValue(ctx as any);
    await llmService.loadModel(MODEL);

    let screenWhileWriting: boolean | undefined;
    (ctx.completion as unknown as jest.Mock).mockImplementation(async () => {
      await flush();
      screenWhileWriting = device.setKeepScreenOn.mock.calls.at(-1)?.[0] as boolean | undefined;
      return { text: 'Summary of the earlier conversation.', content: 'Summary of the earlier conversation.', timings: {} };
    });

    await llmService.generateWithMaxTokens([{ role: 'user', content: 'Summarise this chat.' }] as any, 64);
    await flush();

    expect(screenWhileWriting).toBe(true);
    expect(device.setKeepScreenOn.mock.calls.at(-1)?.[0]).toBe(false);
  });
});
