/**
 * Integration check for F12: changing the tool-budget override or the active model changes the very
 * next real generation turn. The same path serves Chat, Agent Mode and coding chats.
 */
import { installNativeBoundary, GB } from '../../harness/nativeBoundary';
import { makeGenDeps } from '../../harness/genDeps';

type CompletionRequest = { tools?: Array<{ function?: { name?: string } }>; messages?: Array<{ content?: string }> };

const TOOLS = ['calculator', 'web_search', 'get_current_datetime', 'read_file', 'list_files'];
const MESSAGE = 'Search the web, calculate 2 + 2, tell me the time, read notes.txt and list files.';

async function prepare() {
  const boundary = installNativeBoundary({ llama: true, fs: true, ram: { platform: 'android', totalBytes: 12 * GB, availBytes: 8 * GB } });
  const { llmService } = require('../../../src/services/llm');
  const { hardwareService } = require('../../../src/services/hardware');
  const { useChatStore } = require('../../../src/stores');
  boundary.fs!.seedFile('/models/small.gguf', 500 * 1024 * 1024);
  await hardwareService.refreshMemoryInfo();
  await llmService.loadModel('/models/small.gguf');
  const activeModel = { id: 'switch-model', name: 'SmolLM2-360M', engine: 'llama' as const, filePath: '/models/small.gguf' };
  const convId = useChatStore.getState().createConversation(activeModel.id, 'Switch model chat');
  useChatStore.getState().addMessage(convId, { role: 'user', content: MESSAGE });
  const { deps } = makeGenDeps({
    activeModelId: activeModel.id,
    activeModel,
    activeModelInfo: { isRemote: false, model: activeModel, modelId: activeModel.id, modelName: activeModel.name },
    activeConversationId: convId,
    supportsToolCalling: true,
    settings: {
      showGenerationDetails: false, imageGenerationMode: 'auto', autoDetectMethod: 'pattern', classifierModelId: null,
      systemPrompt: 'You are helpful.', enabledTools: TOOLS, thinkingEnabled: false, autoSteps: false, readLongInParts: false,
    },
  });
  const { startGenerationFn } = require('../../../src/screens/ChatScreen/useChatGenerationActions');
  const { useModelTierOverrides } = require('../../../src/services/models/modelTierOverrides');
  return { boundary, convId, deps, startGenerationFn, useChatStore, useModelTierOverrides };
}

function lastRequest(boundary: { llama?: { calls: { completion: unknown[][] } } }): CompletionRequest {
  const calls = boundary.llama!.calls.completion;
  return calls[calls.length - 1][0] as CompletionRequest;
}

describe('tool tier follows the active model and its override (F12)', () => {
  it('uses a new override on the next turn, then a newly chosen model on the next turn', async () => {
    const { boundary, convId, deps, startGenerationFn, useChatStore, useModelTierOverrides } = await prepare();

    await useModelTierOverrides.getState().setOverride('switch-model', 'standard');
    boundary.llama!.scriptCompletion({ text: 'Done one.' });
    await startGenerationFn(deps, { targetConversationId: convId, messageText: MESSAGE, setDebugInfo: () => {} });
    expect(lastRequest(boundary).tools?.length ?? 0).toBeGreaterThan(3);

    await useModelTierOverrides.getState().setOverride('switch-model', 'tiny');
    useChatStore.getState().addMessage(convId, { role: 'user', content: MESSAGE });
    boundary.llama!.scriptCompletion({ text: 'Done two.' });
    await startGenerationFn(deps, { targetConversationId: convId, messageText: MESSAGE, setDebugInfo: () => {} });
    const tinyTurn = lastRequest(boundary);
    expect(tinyTurn.tools ?? []).toHaveLength(0);
    expect(JSON.stringify(tinyTurn.messages ?? [])).toContain('Answer the person directly');

    await useModelTierOverrides.getState().setOverride('switch-model', null);
    const bigModel = { id: 'big-model', name: 'Llama-3-8B', engine: 'llama' as const, filePath: '/models/small.gguf' };
    deps.activeModelId = bigModel.id;
    deps.activeModel = bigModel;
    deps.activeModelInfo = { isRemote: false, model: bigModel, modelId: bigModel.id, modelName: bigModel.name };
    useChatStore.getState().addMessage(convId, { role: 'user', content: MESSAGE });
    boundary.llama!.scriptCompletion({ text: 'Done three.' });
    await startGenerationFn(deps, { targetConversationId: convId, messageText: MESSAGE, setDebugInfo: () => {} });
    expect(lastRequest(boundary).tools?.length ?? 0).toBeGreaterThan(3);
  });
});
