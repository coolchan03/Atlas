import type { LLMProvider, StreamCallbacks } from '../../../src/services/providers/types';
import { providerRegistry } from '../../../src/services/providers';
import { useRemoteServerStore } from '../../../src/stores/remoteServerStore';
import { useProviderFallbackStore } from '../../../src/services/providerFallback';
import { useKeyPoolStore } from '../../../src/services/credentials/keyPool';
import {
  generateRemoteReply, generateRemoteWithToolsFallback, resolveFallbackProvider,
} from '../../../src/services/remoteFallback';

const MESSAGES = [{ id: 'u', role: 'user' as const, content: 'Hello', timestamp: 0 }];

function fakeProvider(id: string, over: Record<string, unknown> = {}): LLMProvider {
  return {
    id, type: 'openai-compatible',
    capabilities: { supportsVision: false, supportsToolCalling: true, supportsThinking: false },
    loadModel: jest.fn(async () => {}), unloadModel: jest.fn(async () => {}),
    isModelLoaded: () => true, getLoadedModelId: () => null,
    generate: jest.fn(async () => {}),
    stopGeneration: jest.fn(async () => {}), getTokenCount: jest.fn(async () => 0), isReady: jest.fn(async () => true),
    ...over,
  } as unknown as LLMProvider;
}

const baseOptions = { temperature: 0.2, maxTokens: 100 };

describe('generateRemoteReply settles once', () => {
  it('uses the completion text and ignores a late error callback', async () => {
    const provider = fakeProvider('p', {
      generate: jest.fn((_m, _o, callbacks: StreamCallbacks) => {
        callbacks.onToken('A');
        callbacks.onComplete({ content: 'final' });
        callbacks.onError(new Error('late'));
        callbacks.onComplete({ content: 'second' });
        return Promise.resolve();
      }),
    });
    await expect(generateRemoteReply({ provider, messages: MESSAGES, options: baseOptions })).resolves.toBe('final');
  });

  it('returns the streamed text when the provider promise ends without callbacks', async () => {
    const streamed = fakeProvider('p', {
      generate: jest.fn((_m, _o, callbacks: StreamCallbacks) => {
        callbacks.onToken('A');
        callbacks.onToken('B');
        return Promise.resolve();
      }),
    });
    await expect(generateRemoteReply({ provider: streamed, messages: MESSAGES, options: baseOptions })).resolves.toBe('AB');
    const silent = fakeProvider('p', { generate: jest.fn(() => Promise.resolve()) });
    await expect(generateRemoteReply({ provider: silent, messages: MESSAGES, options: baseOptions })).resolves.toBe('');
  });

  it('rejects on a synchronous throw, a rejected promise and a timeout', async () => {
    const throws = fakeProvider('p', { generate: jest.fn(() => { throw new Error('offline'); }) });
    await expect(generateRemoteReply({ provider: throws, messages: MESSAGES, options: baseOptions })).rejects.toThrow('offline');
    const rejects = fakeProvider('p', { generate: jest.fn(() => Promise.reject(new Error('network down'))) });
    await expect(generateRemoteReply({ provider: rejects, messages: MESSAGES, options: baseOptions })).rejects.toThrow('network down');
    const hangs = fakeProvider('p', { generate: jest.fn(() => new Promise(() => undefined)) });
    await expect(generateRemoteReply({ provider: hangs, messages: MESSAGES, options: baseOptions, timeoutMs: 20 }))
      .rejects.toThrow(/timed out/);
  });
});

describe('resolveFallbackProvider picks the model per server', () => {
  afterEach(() => {
    providerRegistry.unregisterProvider('primary');
    providerRegistry.unregisterProvider('backup');
    useRemoteServerStore.setState({ servers: [], discoveredModels: {}, activeServerId: null, activeRemoteTextModelId: null } as never);
  });

  function setupStore(discovered: Record<string, unknown>): void {
    useRemoteServerStore.setState({
      servers: [
        { id: 'primary', name: 'Primary', endpoint: 'http://primary.local', providerType: 'openai-compatible', createdAt: 'now' },
        { id: 'backup', name: 'Backup Server', endpoint: 'http://backup.local', providerType: 'openai-compatible', createdAt: 'now' },
      ],
      discoveredModels: discovered,
      activeServerId: 'primary',
      activeRemoteTextModelId: 'primary-model',
    } as never);
  }

  it('loads the first discovered model of a backup server, never the active server model', async () => {
    setupStore({ backup: [{ id: 'backup-small', name: 'backup-small' }] });
    const loadModel = jest.fn(async () => {});
    providerRegistry.registerProvider('backup', fakeProvider('backup', { getLoadedModelId: () => 'old-model', loadModel }));
    await resolveFallbackProvider({ target: { serverId: 'backup' }, isFallback: true });
    expect(loadModel).toHaveBeenCalledWith('backup-small');
    expect(loadModel).not.toHaveBeenCalledWith('primary-model');
  });

  it('uses the model chosen for the backup server', async () => {
    setupStore({ backup: [{ id: 'backup-small', name: 'backup-small' }] });
    const loadModel = jest.fn(async () => {});
    providerRegistry.registerProvider('backup', fakeProvider('backup', { loadModel }));
    await resolveFallbackProvider({ target: { serverId: 'backup', modelId: 'chosen-model' }, isFallback: true });
    expect(loadModel).toHaveBeenCalledWith('chosen-model');
  });

  it('refuses a backup server with no model and asks the person to choose one', async () => {
    setupStore({});
    const loadModel = jest.fn(async () => {});
    providerRegistry.registerProvider('backup', fakeProvider('backup', { loadModel }));
    await expect(resolveFallbackProvider({ target: { serverId: 'backup' }, isFallback: true }))
      .rejects.toThrow('No model selected for the backup server "Backup Server". Choose a model for it in Backup servers settings.');
    expect(loadModel).not.toHaveBeenCalled();
  });

  it('uses the active remote text model for the primary server', async () => {
    setupStore({ primary: [{ id: 'primary-discovered', name: 'primary-discovered' }] });
    const loadModel = jest.fn(async () => {});
    providerRegistry.registerProvider('primary', fakeProvider('primary', { loadModel }));
    await resolveFallbackProvider({ target: { serverId: 'primary' }, isFallback: false });
    expect(loadModel).toHaveBeenCalledWith('primary-model');
  });

  it('refuses a backup server that is not set up', async () => {
    setupStore({});
    await expect(resolveFallbackProvider({ target: { serverId: 'missing' }, isFallback: true }))
      .rejects.toThrow(/is not set up/);
  });
});

describe('tool-calling generation with fallbacks settles', () => {
  beforeEach(() => {
    providerRegistry.unregisterProvider('srv');
    providerRegistry.unregisterProvider('backup');
    useRemoteServerStore.setState({ servers: [], discoveredModels: {}, activeServerId: 'srv', activeRemoteTextModelId: 'm' } as never);
    useProviderFallbackStore.setState({ enabled: true, targets: [] });
    useKeyPoolStore.setState({ health: {}, keyCounts: {} });
  });

  afterEach(() => {
    providerRegistry.unregisterProvider('srv');
    providerRegistry.unregisterProvider('backup');
    useProviderFallbackStore.setState({ enabled: true, targets: [] });
  });

  const runTools = (provider: LLMProvider, timeoutMs?: number) => generateRemoteWithToolsFallback({
    provider, messages: MESSAGES, tools: [], thinkingRequested: false, ...(timeoutMs ? { timeoutMs } : {}),
  });

  it('resolves streamed text when the provider ends without a callback', async () => {
    const provider = fakeProvider('srv', {
      generate: jest.fn((_m, _o, callbacks: StreamCallbacks) => {
        callbacks.onToken('Hi');
        return Promise.resolve();
      }),
    });
    await expect(runTools(provider)).resolves.toEqual({ fullResponse: 'Hi', toolCalls: [] });
  });

  it('rejects when the provider ends without callbacks or text', async () => {
    await expect(runTools(fakeProvider('srv', { generate: jest.fn(() => Promise.resolve()) })))
      .rejects.toThrow(/timed out or gave no answer/);
  });

  it('rejects on a timeout instead of hanging', async () => {
    const hangs = fakeProvider('srv', { generate: jest.fn(() => new Promise(() => undefined)) });
    await expect(runTools(hangs, 20)).rejects.toThrow(/timed out/);
  });

  it('parses the first completion once and ignores late callbacks', async () => {
    const provider = fakeProvider('srv', {
      generate: jest.fn((_m, _o, callbacks: StreamCallbacks) => {
        callbacks.onComplete({ content: 'Done', toolCalls: [{ id: 't1', name: 'calculator', arguments: '{"expression":"1+1"}' }] });
        callbacks.onError(new Error('late'));
        callbacks.onComplete({ content: 'second' });
        return Promise.resolve();
      }),
    });
    const result = await runTools(provider);
    expect(result.fullResponse).toBe('Done');
    expect(result.toolCalls).toEqual([{ id: 't1', name: 'calculator', arguments: { expression: '1+1' } }]);
  });

  it('reports a synchronous throw from generate', async () => {
    const throws = fakeProvider('srv', { generate: jest.fn(() => { throw new Error('boom'); }) });
    await expect(runTools(throws)).rejects.toThrow('boom');
  });

  it('lets a backup server answer when the primary gives no answer', async () => {
    useProviderFallbackStore.setState({ enabled: true, targets: [{ serverId: 'backup', modelId: 'm2' }] });
    const primary = fakeProvider('srv', { generate: jest.fn(() => Promise.resolve()) });
    const backup = fakeProvider('backup', {
      getLoadedModelId: () => 'm2',
      generate: jest.fn(async (_m, _o, callbacks: StreamCallbacks) => { callbacks.onComplete({ content: 'Backup reply' }); }),
    });
    providerRegistry.registerProvider('backup', backup);
    const result = await runTools(primary);
    expect(result).toEqual({ fullResponse: 'Backup reply', toolCalls: [] });
    expect(primary.generate).toHaveBeenCalledTimes(1);
    expect(backup.generate).toHaveBeenCalledTimes(1);
  });
});
