/**
 * Integration check for audit W04: the real generation path sends no tools for tiny (<1B)
 * local models in ordinary chat, and at most three relevant tools for small (1-2B) models.
 */
import { installNativeBoundary, GB } from '../../harness/nativeBoundary';
import { makeGenDeps } from '../../harness/genDeps';

type CompletionRequest = { tools?: Array<{ function?: { name?: string } }>; messages?: Array<{ content?: string }> };

function setupBoundary() {
  return installNativeBoundary({ llama: true, fs: true, ram: { platform: 'android', totalBytes: 12 * GB, availBytes: 8 * GB } });
}

async function prepare(message: string, modelName: string, modelId: string, enabledTools: string[]) {
  const boundary = setupBoundary();
  const { llmService } = require('../../../src/services/llm');
  const { hardwareService } = require('../../../src/services/hardware');
  const { useChatStore } = require('../../../src/stores');
  boundary.fs!.seedFile('/models/small.gguf', 500 * 1024 * 1024);
  await hardwareService.refreshMemoryInfo();
  await llmService.loadModel('/models/small.gguf');
  const activeModel = { id: modelId, name: modelName, engine: 'llama', filePath: '/models/small.gguf' };
  const convId = useChatStore.getState().createConversation(modelId, 'Model budget chat');
  useChatStore.getState().addMessage(convId, { role: 'user', content: message });
  const { deps, captured } = makeGenDeps({
    activeModelId: modelId,
    activeModel,
    activeModelInfo: { isRemote: false, model: activeModel, modelId, modelName },
    activeConversationId: convId,
    supportsToolCalling: true,
    settings: {
      showGenerationDetails: false, imageGenerationMode: 'auto', autoDetectMethod: 'pattern', classifierModelId: null,
      systemPrompt: 'You are helpful.', enabledTools, thinkingEnabled: false, autoSteps: false, readLongInParts: false,
    },
  });
  // Require the generation module after the boundary reset so it shares this test's service instances.
  const { startGenerationFn } = require('../../../src/screens/ChatScreen/useChatGenerationActions');
  return { boundary, convId, deps, captured, useChatStore, startGenerationFn };
}

describe('local model tool budget in real generation (W04)', () => {
  it('sends no tools and no Agent Mode prompt for a tiny model in ordinary chat', async () => {
    const message = 'Search the web and calculate 2 + 2.';
    const { boundary, convId, deps, captured, useChatStore, startGenerationFn } = await prepare(
      message,
      'SmolLM2-360M-Instruct',
      'tiny',
      ['calculator', 'web_search', 'get_current_datetime'],
    );
    useChatStore.getState().setConversationAgentMode(convId, true);
    boundary.llama!.scriptCompletion({ text: '2 + 2 is 4.' });
    await startGenerationFn(deps, { targetConversationId: convId, messageText: message, setDebugInfo: () => {} });

    const requests = boundary.llama!.calls.completion.map((call) => call[0] as CompletionRequest);
    expect(requests.length).toBeGreaterThan(0);
    expect(requests.every((request) => request.tools == null)).toBe(true);
    expect(JSON.stringify(requests[0].messages ?? [])).toContain('Answer the person directly');
    expect(captured.alerts.some((alert) => alert.title === 'Start Agent run?')).toBe(false);
  });

  it('caps a small model to three relevant tools', async () => {
    const message = 'Search the web for the weather, calculate 2 + 2, tell me the time, read notes.txt and list files.';
    const { boundary, convId, deps, startGenerationFn } = await prepare(
      message,
      'Qwen2.5-1.5B-Instruct',
      'small',
      ['calculator', 'web_search', 'get_current_datetime', 'read_file', 'list_files'],
    );
    boundary.llama!.scriptCompletion({ text: 'Done.' });
    await startGenerationFn(deps, { targetConversationId: convId, messageText: message, setDebugInfo: () => {} });

    const requests = boundary.llama!.calls.completion.map((call) => call[0] as CompletionRequest);
    const firstTools = requests[0]?.tools ?? [];
    expect(firstTools.length).toBeGreaterThan(0);
    expect(firstTools.length).toBeLessThanOrEqual(3);
  });
});
