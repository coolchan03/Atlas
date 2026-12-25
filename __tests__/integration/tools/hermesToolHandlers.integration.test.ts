/**
 * Hermes tool handlers: a failed external memory save is reported, and skill improvement asks the active remote
 * model (with key pool and backups) when no local llama model is loaded.
 */
import { executeToolCall } from '../../../src/services/tools/handlers';
import { llmService } from '../../../src/services/llm';
import { liteRTService } from '../../../src/services/litert';
import { providerRegistry } from '../../../src/services/providers';
import type { LLMProvider, StreamCallbacks } from '../../../src/services/providers/types';
import { useChatStore } from '../../../src/stores/chatStore';
import { useRemoteServerStore } from '../../../src/stores/remoteServerStore';
import { useProviderFallbackStore } from '../../../src/services/providerFallback';
import { useMemoryProviderSettings } from '../../../src/memory/memoryProviders';
import { parseSkill } from '../../../src/skills/parseSkill';
import { useSkills } from '../../../src/skills/skillsStore';

jest.mock('../../../src/services/llm');
jest.mock('../../../src/services/litert');
jest.mock('../../../src/atlasTools/deviceTools', () => {
  const actual = jest.requireActual('../../../src/atlasTools/deviceTools');
  return { ...actual, confirm: jest.fn() };
});

const { confirm } = require('../../../src/atlasTools/deviceTools');
const originalFetch = global.fetch;

const call = (name: string, args: Record<string, unknown> = {}, conversationId?: string) =>
  executeToolCall({ id: `call-${name}`, name, arguments: args, ...(conversationId ? { context: { conversationId } } : {}) });

function fakeProvider(id: string, over: Record<string, unknown> = {}): LLMProvider {
  return {
    id, type: 'openai-compatible',
    capabilities: { supportsVision: false, supportsToolCalling: true, supportsThinking: false },
    loadModel: jest.fn(async () => {}), unloadModel: jest.fn(async () => {}),
    isModelLoaded: () => true, getLoadedModelId: () => 'big',
    generate: jest.fn(async () => {}),
    stopGeneration: jest.fn(async () => {}), getTokenCount: jest.fn(async () => 0), isReady: jest.fn(async () => true),
    ...over,
  } as unknown as LLMProvider;
}

beforeEach(() => {
  jest.clearAllMocks();
  (llmService as jest.Mocked<typeof llmService>).isModelLoaded.mockReturnValue(false);
  (llmService as jest.Mocked<typeof llmService>).isCurrentlyGenerating.mockReturnValue(false);
  (liteRTService as jest.Mocked<typeof liteRTService>).isModelLoaded.mockReturnValue(false);
  useRemoteServerStore.setState({ servers: [], discoveredModels: {}, activeServerId: null, activeRemoteTextModelId: null } as never);
  useProviderFallbackStore.setState({ enabled: true, targets: [] });
  useSkills.setState({ skills: [] });
});

afterEach(() => {
  global.fetch = originalFetch;
  providerRegistry.unregisterProvider('srv');
  useMemoryProviderSettings.setState({ provider: 'local', keys: {} });
  useRemoteServerStore.setState({ servers: [], discoveredModels: {}, activeServerId: null, activeRemoteTextModelId: null } as never);
});

describe('remember reports a failed external save', () => {
  it('keeps the local reply and appends what went wrong', async () => {
    global.fetch = jest.fn(async () => ({ ok: false, status: 503, text: async () => 'down' })) as unknown as typeof fetch;
    useMemoryProviderSettings.setState({ provider: 'mem0', keys: { mem0: 'test-key' } });
    const res = await call('remember', { fact: 'The main vendor is Acme Software.' });
    expect(res.error).toBeUndefined();
    expect(res.content).toMatch(/Acme Software/);
    expect(res.content).toMatch(/The external memory provider did not save this fact: Mem0 did not save the fact: Mem0 returned HTTP 503\./);
  });
});

describe('improve_skill asks the active remote model when no local model is loaded', () => {
  it('writes lessons through the remote provider and saves after a yes', async () => {
    const existing = parseSkill('---\nname: bank-check\ndescription: Use when the person checks the weekly bank records against the ledger.\n---\n# Steps\n1. Open the ledger.');
    useSkills.getState().add(existing);
    const conversationId = useChatStore.getState().createConversation('model-x', 'Skill chat');
    useChatStore.getState().addMessage(conversationId, { role: 'user', content: 'Check the bank records for March.' });
    const remote = fakeProvider('srv', {
      generate: jest.fn(async (_messages: unknown, _options: unknown, callbacks: StreamCallbacks) => {
        callbacks.onComplete({ content: '- Confirm the closing date with the person first.' });
      }),
    });
    providerRegistry.registerProvider('srv', remote);
    useRemoteServerStore.setState({ activeServerId: 'srv', activeRemoteTextModelId: 'big' } as never);
    (confirm as jest.Mock).mockResolvedValueOnce(true);

    const res = await call('improve_skill', { skill: 'bank-check' }, conversationId);
    expect(res.error).toBeUndefined();
    expect(res.content).toContain('Updated the skill /bank-check with 1 lesson.');
    expect(remote.generate).toHaveBeenCalledTimes(1);
    expect((llmService as jest.Mocked<typeof llmService>).generateResponse).not.toHaveBeenCalled();
    const stored = useSkills.getState().skills.find((skill) => skill.name === 'bank-check');
    expect(stored?.body).toContain('Confirm the closing date with the person first.');
    useChatStore.getState().deleteConversation(conversationId);
  });
});
