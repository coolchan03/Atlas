import { registerHook, HOOKS } from './hookRegistry';
import { logIgnored } from '../utils/logIgnored';

/**
 * The few places core code needs something from a higher layer (loading a model, telling the chat a message was cut) go
 * through named hooks, so core never imports upward. This wires each hook to its implementation; the implementations are
 * required when called, so nothing heavy loads at start-up. Called once by the app and by the test setup.
 */
export function registerAtlasHooks(): void {
  registerHook(HOOKS.ensureTextModel, (modelId: string | null) => require('../atlasTools/models').ensureTextModel(modelId));
  registerHook(HOOKS.agentModelChosen, (modelId: string) => { require('../atlasTools/models').switchToModelInBackground(modelId); });
  registerHook(HOOKS.protectedProjectIds, () => {
    const { projectStoreRef } = require('../stores/storeRefs');
    try { return (projectStoreRef().getState().projects as Array<{ id: string; pinVerifier?: string }>).filter((p) => p.pinVerifier).map((p) => p.id); } catch { return []; }
  });
  registerHook(HOOKS.generationActive, () => { try { return !!require('../services/llm').llmService.isCurrentlyGenerating(); } catch { return false; } });
  registerHook(HOOKS.picturesNeedVision, (messages: unknown[], requireVision: boolean) => require('../services/visionComeback').preparePictures(messages, requireVision));
  registerHook(HOOKS.messageCut, (latest: number, budget: number) => { require('../services/longMessageNotice').postLongMessageNotice(latest, budget); });
  // Windows local API: let other programs use the app's model on 127.0.0.1 (OpenAI-compatible routes and ACP).
  try {
    const bridge = require('../services/apiServer/localApiBridge') as typeof import('../services/apiServer/localApiBridge');
    if (bridge.isLocalApiSupported()) {
      bridge.registerDesktopApiBridge(async (request, onToken) => {
        const { askActiveModel } = require('../services/activeModel') as typeof import('../services/activeModel');
        const messages = request.messages.map((m) => ({ role: m.role, content: m.content }));
        const answer = await askActiveModel(messages, {
          ...(request.maxTokens ? { maxTokens: request.maxTokens } : {}),
          ...(typeof request.temperature === 'number' ? { temperature: request.temperature } : {}),
          onToken,
        });
        return { content: answer.content, ...(answer.model ? { model: answer.model } : {}) };
      }, {
        models: () => {
          const { listActiveModels } = require('../services/activeModel') as typeof import('../services/activeModel');
          return listActiveModels();
        },
      });
    }
  } catch (error) { /* Not on Windows, or the host has no API bridge. */ logIgnored('atlasHooks.ts api bridge')(error); }
  // Restore keys kept in the OS keychain for external memory and X search.
  try {
    const memory = require('../memory/memoryProviders') as typeof import('../memory/memoryProviders');
    void memory.useMemoryProviderSettings.getState().loadSecureKeys();
  } catch (error) { logIgnored('atlasHooks.ts memory keys')(error); }
  try {
    const xsearch = require('../services/tools/xSearch') as typeof import('../services/tools/xSearch');
    void xsearch.useXSearchSettings.getState().loadSecureKey();
  } catch (error) { logIgnored('atlasHooks.ts x search key')(error); }
}
