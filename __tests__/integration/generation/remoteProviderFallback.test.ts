/**
 * Remote generation with key pools and backup servers: the real generationService, store, provider registry and
 * fallback runner work together; only the provider's network call is faked.
 */
import * as Keychain from 'react-native-keychain';
import { generationService } from '../../../src/services/generationService';
import { generationSession } from '../../../src/services/generationSession';
import { providerRegistry } from '../../../src/services/providers';
import { useChatStore } from '../../../src/stores/chatStore';
import { useRemoteServerStore } from '../../../src/stores/remoteServerStore';
import { llmService } from '../../../src/services/llm';
import { useProviderFallbackStore } from '../../../src/services/providerFallback';
import { getKeyPool, setProviderKeys, useKeyPoolStore } from '../../../src/services/credentials/keyPool';
import { resetStores, setupWithConversation, flushPromises } from '../../utils/testHelpers';
import { createMessage } from '../../utils/factories';
import type { LLMProvider, StreamCallbacks } from '../../../src/services/providers/types';

jest.mock('../../../src/services/llm');
const mockLlmService = llmService as jest.Mocked<typeof llmService>;

const PRIMARY = 'primary-server';
const BACKUP = 'backup-server';
let vault: Record<string, string> = {};

function makeFailingProvider(id: string, message = 'HTTP 503: server returned an error body (3 characters)'): LLMProvider {
  return {
    id, type: 'openai-compatible' as never,
    capabilities: { supportsVision: false, supportsToolCalling: true, supportsThinking: false },
    loadModel: jest.fn(async () => {}), unloadModel: jest.fn(async () => {}),
    isModelLoaded: () => true, getLoadedModelId: () => 'model-a',
    generate: jest.fn(async () => { throw new Error(message); }),
    stopGeneration: jest.fn(async () => {}), getTokenCount: jest.fn(async () => 0), isReady: jest.fn(async () => true),
  };
}

function makeAnswerProvider(id: string, answer: string): LLMProvider {
  return {
    id, type: 'openai-compatible' as never,
    capabilities: { supportsVision: false, supportsToolCalling: true, supportsThinking: false },
    loadModel: jest.fn(async () => {}), unloadModel: jest.fn(async () => {}),
    isModelLoaded: () => true, getLoadedModelId: () => 'model-b',
    generate: jest.fn(async (_messages, _options, callbacks: StreamCallbacks) => {
      callbacks.onToken(answer);
      callbacks.onComplete({ content: answer, meta: { gpu: false } });
    }),
    stopGeneration: jest.fn(async () => {}), getTokenCount: jest.fn(async () => 0), isReady: jest.fn(async () => true),
  };
}

function registerServer(id: string, name: string, modelId: string): void {
  const store = useRemoteServerStore.getState();
  store.addServer({ name, endpoint: `http://${id}.local`, providerType: 'openai-compatible' });
  const created = useRemoteServerStore.getState().servers.find((s) => s.name === name);
  if (!created) throw new Error('server was not added');
  const createdId = created.id;
  // The server id is chosen by the store; rename it in place so tests can name providers clearly.
  useRemoteServerStore.setState((state) => ({
    servers: state.servers.map((s) => (s.id === createdId ? { ...s, id } : s)),
    discoveredModels: { ...state.discoveredModels, [id]: [{
      id: modelId, name: modelId, serverId: id, lastUpdated: 'now',
      capabilities: { supportsVision: false, supportsToolCalling: true, supportsThinking: false },
    }] },
  }));
}

function useServers(activeId: string, modelId: string): void {
  useRemoteServerStore.setState({ activeServerId: activeId, activeRemoteTextModelId: modelId });
}

beforeEach(async () => {
  vault = {};
  resetStores();
  jest.clearAllMocks();
  generationSession._reset();
  (Keychain.setGenericPassword as jest.Mock).mockImplementation(async (_u: string, pass: string, opts: { service: string }) => { vault[opts.service] = pass; return true; });
  (Keychain.getGenericPassword as jest.Mock).mockImplementation(async (opts: { service: string }) => (vault[opts.service] ? { username: 'providerkeys', password: vault[opts.service] } : false));
  (Keychain.resetGenericPassword as jest.Mock).mockImplementation(async (opts: { service: string }) => { delete vault[opts.service]; return true; });
  useProviderFallbackStore.setState({ enabled: true, targets: [] });
  useKeyPoolStore.setState({ health: {}, keyCounts: {} });
  mockLlmService.isModelLoaded.mockReturnValue(false);
  mockLlmService.getLoadedModelPath.mockReturnValue(null as never);
  await generationService.stopGeneration().catch(() => {});
});

afterEach(() => {
  providerRegistry.unregisterProvider(PRIMARY);
  providerRegistry.unregisterProvider(BACKUP);
  useProviderFallbackStore.setState({ enabled: true, targets: [] });
});

describe('remote generation fallback', () => {
  it('uses a backup server when the active server returns a server error', async () => {
    registerServer(PRIMARY, 'Primary', 'model-a');
    registerServer(BACKUP, 'Backup', 'model-b');
    const primary = makeFailingProvider(PRIMARY);
    const backup = makeAnswerProvider(BACKUP, 'Backup answer');
    providerRegistry.registerProvider(PRIMARY, primary);
    providerRegistry.registerProvider(BACKUP, backup);
    useServers(PRIMARY, 'model-a');
    useProviderFallbackStore.setState({ enabled: true, targets: [{ serverId: BACKUP, modelId: 'model-b' }] });

    const conversationId = setupWithConversation({ modelId: 'model-a' });
    generationSession.begin(conversationId);
    await generationService.generateResponse(conversationId, [createMessage({ role: 'user', content: 'Hello' })]);
    await flushPromises();

    expect(primary.generate).toHaveBeenCalledTimes(1);
    expect(backup.generate).toHaveBeenCalledTimes(1);
    const saved = useChatStore.getState().conversations.find((c) => c.id === conversationId)?.messages ?? [];
    expect(saved.some((m) => m.role === 'assistant' && m.content.includes('Backup answer'))).toBe(true);
    expect(generationService.getState().isGenerating).toBe(false);
  });

  it('does not use a backup server when backups are turned off', async () => {
    registerServer(PRIMARY, 'Primary', 'model-a');
    registerServer(BACKUP, 'Backup', 'model-b');
    providerRegistry.registerProvider(PRIMARY, makeFailingProvider(PRIMARY));
    const backup = makeAnswerProvider(BACKUP, 'Backup answer');
    providerRegistry.registerProvider(BACKUP, backup);
    useServers(PRIMARY, 'model-a');
    useProviderFallbackStore.setState({ enabled: false, targets: [{ serverId: BACKUP, modelId: 'model-b' }] });

    const conversationId = setupWithConversation({ modelId: 'model-a' });
    generationSession.begin(conversationId);
    await expect(generationService.generateResponse(conversationId, [createMessage({ role: 'user', content: 'Hello' })])).rejects.toThrow('HTTP 503');
    expect(backup.generate).not.toHaveBeenCalled();
  });

  it('rotates to the next key of the active server after a rejected key', async () => {
    registerServer(PRIMARY, 'Primary', 'model-a');
    await setProviderKeys(PRIMARY, ['bad-key', 'good-key']);
    const generate = jest.fn(async (_messages, _options, callbacks: StreamCallbacks) => {
      if (generate.mock.calls.length === 1) throw new Error('HTTP 401: server returned an error body (9 characters)');
      callbacks.onToken('Second key answer');
      callbacks.onComplete({ content: 'Second key answer', meta: { gpu: false } });
    });
    const primary: LLMProvider = { ...makeAnswerProvider(PRIMARY, ''), generate: generate as LLMProvider['generate'] };
    providerRegistry.registerProvider(PRIMARY, primary);
    useServers(PRIMARY, 'model-a');

    const conversationId = setupWithConversation({ modelId: 'model-a' });
    generationSession.begin(conversationId);
    await generationService.generateResponse(conversationId, [createMessage({ role: 'user', content: 'Hello' })]);
    await flushPromises();

    expect(generate).toHaveBeenCalledTimes(2);
    const pool = await getKeyPool(PRIMARY);
    expect(pool.health[0].disabled).toBe(true);
    expect(pool.health[1].failures).toBe(0);
    const saved = useChatStore.getState().conversations.find((c) => c.id === conversationId)?.messages ?? [];
    expect(saved.some((m) => m.role === 'assistant' && m.content.includes('Second key answer'))).toBe(true);
  });

  it('does not fail over after words already reached the screen', async () => {
    registerServer(PRIMARY, 'Primary', 'model-a');
    registerServer(BACKUP, 'Backup', 'model-b');
    const primary: LLMProvider = {
      ...makeFailingProvider(PRIMARY),
      generate: jest.fn(async (_messages, _options, callbacks: StreamCallbacks) => {
        callbacks.onToken('Partial words');
        throw new Error('HTTP 503: server returned an error body (3 characters)');
      }),
    };
    providerRegistry.registerProvider(PRIMARY, primary);
    const backup = makeAnswerProvider(BACKUP, 'Backup answer');
    providerRegistry.registerProvider(BACKUP, backup);
    useServers(PRIMARY, 'model-a');
    useProviderFallbackStore.setState({ enabled: true, targets: [{ serverId: BACKUP, modelId: 'model-b' }] });

    const conversationId = setupWithConversation({ modelId: 'model-a' });
    generationSession.begin(conversationId);
    await expect(generationService.generateResponse(conversationId, [createMessage({ role: 'user', content: 'Hello' })])).rejects.toThrow('HTTP 503');
    await flushPromises();

    expect(backup.generate).not.toHaveBeenCalled();
    const saved = useChatStore.getState().conversations.find((c) => c.id === conversationId)?.messages ?? [];
    expect(saved.some((m) => m.role === 'assistant' && m.content.includes('Partial words'))).toBe(true);
  });
});
