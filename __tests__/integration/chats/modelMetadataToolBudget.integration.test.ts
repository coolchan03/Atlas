/**
 * Integration check for NBUG-08: the real generation path uses GGUF metadata and an explicit
 * override ahead of a misleading model name/file name. These tests do not touch real devices.
 */
import { installNativeBoundary, GB } from '../../harness/nativeBoundary';
import { makeGenDeps } from '../../harness/genDeps';

type CompletionRequest = { tools?: Array<{ function?: { name?: string } }>; messages?: Array<{ content?: string }> };

function setupBoundary() {
  return installNativeBoundary({ llama: true, fs: true, ram: { platform: 'android', totalBytes: 12 * GB, availBytes: 8 * GB } });
}

async function prepare(model: Record<string, unknown>, message: string, enabledTools: string[]) {
  const boundary = setupBoundary();
  const { llmService } = require('../../../src/services/llm');
  const { hardwareService } = require('../../../src/services/hardware');
  const { useChatStore } = require('../../../src/stores');
  boundary.fs!.seedFile('/models/small.gguf', 500 * 1024 * 1024);
  await hardwareService.refreshMemoryInfo();
  await llmService.loadModel('/models/small.gguf');
  const modelId = String(model.id);
  const activeModel = { ...model, engine: 'llama', filePath: '/models/small.gguf' };
  const convId = useChatStore.getState().createConversation(modelId, 'Metadata budget chat');
  useChatStore.getState().addMessage(convId, { role: 'user', content: message });
  const { deps } = makeGenDeps({
    activeModelId: modelId,
    activeModel,
    activeModelInfo: { isRemote: false, model: activeModel, modelId, modelName: String(model.name) },
    activeConversationId: convId,
    supportsToolCalling: true,
    settings: {
      showGenerationDetails: false, imageGenerationMode: 'auto', autoDetectMethod: 'pattern', classifierModelId: null,
      systemPrompt: 'You are helpful.', enabledTools, thinkingEnabled: false, autoSteps: false, readLongInParts: false,
    },
  });
  const { startGenerationFn } = require('../../../src/screens/ChatScreen/useChatGenerationActions');
  return { boundary, convId, deps, startGenerationFn };
}

describe('model tier metadata in real generation (NBUG-08)', () => {
  it('keeps the full tool list when GGUF metadata says standard despite a 1.5B file name', async () => {
    const tools = ['calculator', 'web_search', 'get_current_datetime', 'read_file', 'list_files'];
    const message = 'Search the web, calculate 2 + 2, tell me the time, read notes.txt and list files.';
    const { boundary, convId, deps, startGenerationFn } = await prepare({
      id: 'metadata-wins',
      name: 'Tiny-looking 1.5B',
      fileName: 'Qwen2.5-1.5B-Instruct-Q4_K_M.gguf',
      metadata: {
        'general.architecture': 'qwen3', 'general.parameter_count': 8_000_000_000,
        'tokenizer.chat_template': '{% if tools %}{{ tool_call }}{% endif %}{{ content }}',
      },
    }, message, tools);
    boundary.llama!.scriptCompletion({ text: 'Done.' });
    await startGenerationFn(deps, { targetConversationId: convId, messageText: message, setDebugInfo: () => {} });
    const requests = boundary.llama!.calls.completion.map((call) => call[0] as CompletionRequest);
    expect(requests.length).toBeGreaterThan(0);
    expect(requests[0].tools?.length).toBeGreaterThan(3);
  });

  it('keeps the full tool list when a manual override upgrades a tiny-looking model', async () => {
    const tools = ['calculator', 'web_search', 'get_current_datetime', 'read_file', 'list_files'];
    const message = 'Search the web, calculate 2 + 2, tell me the time, read notes.txt and list files.';
    const { boundary, convId, deps, startGenerationFn } = await prepare({
      id: 'override-wins', name: 'SmolLM2-360M', fileName: 'SmolLM2-360M-Instruct-Q4_K_M.gguf',
    }, message, tools);
    // Require after the boundary reset so this override lands in the live module instance.
    require('../../../src/services/models/modelProfile').setSessionModelTierOverride('override-wins', 'standard');
    boundary.llama!.scriptCompletion({ text: 'Done.' });
    await startGenerationFn(deps, { targetConversationId: convId, messageText: message, setDebugInfo: () => {} });
    const requests = boundary.llama!.calls.completion.map((call) => call[0] as CompletionRequest);
    expect(requests.length).toBeGreaterThan(0);
    expect(requests[0].tools?.length).toBeGreaterThan(3);
  });

  it('still caps a misleading 8B file name when GGUF metadata says 360M', async () => {
    const tools = ['calculator', 'web_search', 'get_current_datetime', 'read_file', 'list_files'];
    const message = 'Search the web, calculate 2 + 2, tell me the time, read notes.txt and list files.';
    const { boundary, convId, deps, startGenerationFn } = await prepare({
      id: 'metadata-tiny', name: 'Renamed 8B', fileName: 'Llama-3-8B-Q4_K_M.gguf',
      metadata: { 'general.architecture': 'llama', 'general.parameter_count': 360_000_000 },
    }, message, tools);
    boundary.llama!.scriptCompletion({ text: 'Done.' });
    await startGenerationFn(deps, { targetConversationId: convId, messageText: message, setDebugInfo: () => {} });
    const requests = boundary.llama!.calls.completion.map((call) => call[0] as CompletionRequest);
    expect(requests.length).toBeGreaterThan(0);
    expect(requests[0].tools ?? []).toHaveLength(0);
  });
});
