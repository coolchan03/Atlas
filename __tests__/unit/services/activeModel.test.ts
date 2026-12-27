import * as Keychain from 'react-native-keychain';
import { askActiveModel, listActiveModels } from '../../../src/services/activeModel';
import { llmService } from '../../../src/services/llm';
import { liteRTService } from '../../../src/services/litert';
import { providerRegistry } from '../../../src/services/providers';
import type { LLMProvider, StreamCallbacks } from '../../../src/services/providers/types';
import { useAppStore, useRemoteServerStore } from '../../../src/stores';
import { useProviderFallbackStore } from '../../../src/services/providerFallback';
import { setProviderKeys, useKeyPoolStore } from '../../../src/services/credentials/keyPool';

jest.mock('../../../src/services/llm');
jest.mock('../../../src/services/litert');

const mockLlm = llmService as jest.Mocked<typeof llmService>;
const mockLite = liteRTService as jest.Mocked<typeof liteRTService>;

const MESSAGES = [{ role: 'user', content: 'Hello' }];

function fakeProvider(id: string, over: Record<string, unknown> = {}): LLMProvider {
  return {
    id, type: 'openai-compatible',
    capabilities: { supportsVision: false, supportsToolCalling: true, supportsThinking: false },
    loadModel: jest.fn(async () => {}), unloadModel: jest.fn(async () => {}),
    isModelLoaded: () => true, getLoadedModelId: () => 'remote-model',
    generate: jest.fn(async () => {}),
    stopGeneration: jest.fn(async () => {}), getTokenCount: jest.fn(async () => 0), isReady: jest.fn(async () => true),
    ...over,
  } as unknown as LLMProvider;
}

describe('askActiveModel routes to the model in use', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockLlm.isModelLoaded.mockReturnValue(false);
    mockLlm.isCurrentlyGenerating.mockReturnValue(false);
    mockLite.isModelLoaded.mockReturnValue(false);
    mockLite.isCurrentlyGenerating.mockReturnValue(false);
    mockLite.prepareConversation.mockResolvedValue(undefined as never);
    mockLite.invalidateConversation.mockReturnValue(undefined as never);
    useAppStore.setState({ activeModelId: 'local-1', loadedTextModelId: null } as never);
    useRemoteServerStore.setState({ servers: [], discoveredModels: {}, activeServerId: null, activeRemoteTextModelId: null } as never);
    useProviderFallbackStore.setState({ enabled: true, targets: [] });
    useKeyPoolStore.setState({ health: {}, keyCounts: {} });
  });

  afterEach(() => {
    providerRegistry.unregisterProvider('srv');
    providerRegistry.unregisterProvider('backup');
  });

  it('says what to do when no model is loaded or chosen', async () => {
    await expect(askActiveModel(MESSAGES)).rejects.toThrow('No model is loaded. Load a local model in Atlantis or choose a remote text model first.');
    await expect(askActiveModel([])).rejects.toThrow('at least one message');
  });

  it('uses a loaded llama model with streaming turned into tokens', async () => {
    mockLlm.isModelLoaded.mockReturnValue(true);
    mockLlm.generateResponse.mockImplementation(async (_messages, options) => {
      const stream = options?.onStream as ((chunk: { content: string }) => void) | undefined;
      stream?.({ content: 'Hi ' });
      stream?.({ content: 'there' });
      return 'Hi there';
    });
    const tokens: string[] = [];
    const answer = await askActiveModel(MESSAGES, { maxTokens: 64, onToken: (t) => tokens.push(t) });
    expect(answer).toEqual({ content: 'Hi there', model: 'local-1' });
    expect(tokens).toEqual(['Hi ', 'there']);
    expect(mockLlm.generateResponse).toHaveBeenCalledWith(
      [expect.objectContaining({ role: 'user', content: 'Hello' })],
      expect.objectContaining({ disableThinking: true, maxTokens: 64 }),
    );
  });

  it('refuses while the llama model is already writing a reply', async () => {
    mockLlm.isModelLoaded.mockReturnValue(true);
    mockLlm.isCurrentlyGenerating.mockReturnValue(true);
    await expect(askActiveModel(MESSAGES)).rejects.toThrow(/still writing a reply/);
  });

  it('uses a loaded LiteRT model through its throwaway conversation', async () => {
    mockLite.isModelLoaded.mockReturnValue(true);
    mockLite.generateRaw.mockImplementation(async (_text: string, _media: unknown, handlers?: { onToken?: (t: string) => void }) => {
      handlers?.onToken?.('lite ');
      handlers?.onToken?.('answer');
      return 'lite answer';
    });
    const tokens: string[] = [];
    const answer = await askActiveModel([
      { role: 'system', content: 'Be brief.' },
      { role: 'user', content: 'First question' },
      { role: 'assistant', content: 'First answer' },
      { role: 'user', content: 'Second question' },
    ], { onToken: (t) => tokens.push(t) });
    expect(answer).toEqual({ content: 'lite answer', model: 'local-1' });
    expect(tokens).toEqual(['lite ', 'answer']);
    expect(mockLite.prepareConversation).toHaveBeenCalledWith(
      '__active_model__', 'Be brief.',
      expect.objectContaining({ history: [{ role: 'user', content: 'First question' }, { role: 'assistant', content: 'First answer' }] }),
    );
    expect(mockLite.generateRaw).toHaveBeenCalledWith('Second question', undefined, expect.objectContaining({ onToken: expect.any(Function) }));
    expect(mockLite.invalidateConversation).toHaveBeenCalled();
  });

  it('refuses while LiteRT is already writing a reply, and needs a user message', async () => {
    mockLite.isModelLoaded.mockReturnValue(true);
    mockLite.isCurrentlyGenerating.mockReturnValue(true);
    await expect(askActiveModel(MESSAGES)).rejects.toThrow(/still writing a reply/);
    mockLite.isCurrentlyGenerating.mockReturnValue(false);
    await expect(askActiveModel([{ role: 'system', content: 'Only a note.' }])).rejects.toThrow('The request needs a user message.');
  });

  it('lets a loaded local model win over a selected remote server', async () => {
    mockLlm.isModelLoaded.mockReturnValue(true);
    mockLlm.generateResponse.mockResolvedValue('local wins');
    const remote = fakeProvider('srv', { generate: jest.fn(async (_m, _o, cb: StreamCallbacks) => { cb.onComplete({ content: 'remote' }); }) });
    providerRegistry.registerProvider('srv', remote);
    useRemoteServerStore.setState({ activeServerId: 'srv', activeRemoteTextModelId: 'remote-model' } as never);
    const answer = await askActiveModel(MESSAGES);
    expect(answer.content).toBe('local wins');
    expect(remote.generate).not.toHaveBeenCalled();
  });

  it('uses the selected remote model with no local model loaded, and lists it', async () => {
    const remote = fakeProvider('srv', {
      generate: jest.fn(async (_m, _o, cb: StreamCallbacks) => {
        cb.onToken('Hello ');
        cb.onToken('there');
        cb.onComplete({ content: 'Hello there' });
      }),
    });
    providerRegistry.registerProvider('srv', remote);
    useRemoteServerStore.setState({ activeServerId: 'srv', activeRemoteTextModelId: 'remote-model' } as never);
    const tokens: string[] = [];
    const answer = await askActiveModel(MESSAGES, { onToken: (t) => tokens.push(t) });
    expect(answer).toEqual({ content: 'Hello there', model: 'remote-model' });
    expect(tokens).toEqual(['Hello ', 'there']);
    expect(listActiveModels()).toEqual(['remote-model', 'local-1']);
  });

  it('moves to a backup server when the active server returns a server error', async () => {
    useProviderFallbackStore.setState({ enabled: true, targets: [{ serverId: 'backup', modelId: 'backup-model' }] });
    const primary = fakeProvider('srv', {
      getLoadedModelId: () => 'remote-model',
      generate: jest.fn(async (_m, _o, cb: StreamCallbacks) => { cb.onError(new Error('HTTP 503: service unavailable')); }),
    });
    const backup = fakeProvider('backup', {
      getLoadedModelId: () => 'backup-model',
      generate: jest.fn(async (_m, _o, cb: StreamCallbacks) => { cb.onComplete({ content: 'backup answer' }); }),
    });
    providerRegistry.registerProvider('srv', primary);
    providerRegistry.registerProvider('backup', backup);
    useRemoteServerStore.setState({ activeServerId: 'srv', activeRemoteTextModelId: 'remote-model' } as never);
    const answer = await askActiveModel(MESSAGES);
    expect(answer).toEqual({ content: 'backup answer', model: 'backup-model' });
    expect(primary.generate).toHaveBeenCalledTimes(1);
    expect(backup.generate).toHaveBeenCalledTimes(1);
  });

  it('rotates to the next usable key when the first key is rejected', async () => {
    const vault: Record<string, string> = {};
    (Keychain.setGenericPassword as jest.Mock).mockImplementation(async (_u: string, pass: string, opts: { service: string }) => {
      vault[opts.service] = pass;
      return true;
    });
    (Keychain.getGenericPassword as jest.Mock).mockImplementation(async (opts: { service: string }) => (
      vault[opts.service] ? { username: 'providerkeys', password: vault[opts.service] } : false
    ));
    (Keychain.resetGenericPassword as jest.Mock).mockImplementation(async (opts: { service: string }) => {
      delete vault[opts.service];
      return true;
    });
    await setProviderKeys('srv', ['bad-key', 'good-key']);
    let currentKey = '';
    const updateConfig = jest.fn(({ apiKey }: { apiKey?: string }) => { currentKey = apiKey ?? ''; });
    const primary = fakeProvider('srv', {
      getLoadedModelId: () => 'remote-model',
      updateConfig,
      generate: jest.fn(async (_m, _o, cb: StreamCallbacks) => {
        if (currentKey === 'bad-key') cb.onError(new Error('HTTP 401: Invalid API key'));
        else {
          cb.onToken('from good key');
          cb.onComplete({ content: 'from good key' });
        }
      }),
    });
    providerRegistry.registerProvider('srv', primary);
    useRemoteServerStore.setState({ activeServerId: 'srv', activeRemoteTextModelId: 'remote-model' } as never);
    const answer = await askActiveModel(MESSAGES);
    expect(answer.content).toBe('from good key');
    expect(updateConfig.mock.calls.map((call) => call[0].apiKey)).toEqual(['bad-key', 'good-key']);
    expect(primary.generate).toHaveBeenCalledTimes(2);
  });

  it('reports an empty answer when a provider ends without calling back', async () => {
    const silent = fakeProvider('srv', { generate: jest.fn(() => undefined) });
    providerRegistry.registerProvider('srv', silent);
    useRemoteServerStore.setState({ activeServerId: 'srv', activeRemoteTextModelId: 'remote-model' } as never);
    await expect(askActiveModel(MESSAGES)).rejects.toThrow('The remote model returned an empty answer.');
  });
});
