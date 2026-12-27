import { liveCameraActive } from '../atlasVoice/liveCameraActivity';
import { useModelRouting } from '../stores/modelRoutingStore';
import { applyLocalRoute, chooseTextModel } from './modelRouting';
import { generationSession } from './generationSession';
import logger from '../utils/logger';

let switching = false;
export const isTextRoutingBusy = () => switching;
type RoutingDeps = { activeModelId: string | null; activeModelInfo?: { isRemote: boolean }; researchMode?: boolean; settings?: Record<string, unknown> };
type RoutingCall = { targetConversationId: string; messageText: string };
type Result<T extends RoutingDeps> = { cancelled: true } | { cancelled: false; deps: T };

function needsMediaModel(id:string,messages:import('../types').Message[]|undefined):boolean {
  return liveCameraActive(id)||!!messages?.some(m=>m.attachments?.some(a=>a.type!=='document'));
}

/** Foreground, ordinary local text only. Model selection changes only after a verified native load. */
export function maybeRouteForegroundText<T extends RoutingDeps>(deps: T, call: RoutingCall): Promise<Result<T>> | undefined {
  const config = useModelRouting.getState();
  if (!config.enabled || switching || deps.activeModelInfo?.isRemote || deps.researchMode) return undefined;
  const { useAppStore, useChatStore, useRemoteServerStore } = require('../stores') as typeof import('../stores');
  const state = useAppStore.getState();
  const originalId = state.activeModelId;
  const remote = () => !!useRemoteServerStore.getState().activeRemoteTextModelId;
  const chat = () => useChatStore.getState().conversations.find(c => c.id === call.targetConversationId);
  if (remote() || originalId !== deps.activeModelId || !chat()) return undefined;
  // A live camera turn has an inference-only image, not a saved attachment.
  // Keep the selected vision model even when the saved chat looks text-only.
  if (needsMediaModel(call.targetConversationId, chat()?.messages)) return undefined;
  const nextId = chooseTextModel(config, { text: call.messageText, currentId: originalId, installedIds: state.downloadedModels.map(m => m.id) });
  const candidate = state.downloadedModels.find(m => m.id === nextId);
  if (!candidate) return undefined;
  const { activeModelService, generationService, imageGenerationService } = require('.') as typeof import('.');
  const { isModelReady, activeLocalTextCapabilities } = require('./engines') as typeof import('./engines');
  if (generationService.getState().isGenerating || imageGenerationService.getState().isGenerating) return undefined;
  const stillCurrent = () => generationSession.getConversationId() === call.targetConversationId && !!chat()
    && useAppStore.getState().activeModelId === originalId && !remote()
    && useModelRouting.getState().enabled
    && !!useAppStore.getState().downloadedModels.find(m => m.id === candidate.id);
  switching = true;
  return applyLocalRoute({
    load: () => activeModelService.loadTextModel(candidate.id, undefined, { preserveSelection: true }),
    stillCurrent,
    ready: () => isModelReady(candidate),
    select: () => useAppStore.getState().setActiveModelId(candidate.id),
  }).then((outcome): Result<T> => {
    if (outcome === 'cancelled') return { cancelled: true };
    if (outcome === 'fallback') {
      logger.warn('[TextRoute] Alternate local model unavailable; keeping previous selection.');
      return { cancelled: false, deps };
    }
    const capabilities = activeLocalTextCapabilities(candidate);
    logger.log('[TextRoute] Selected configured local model:', candidate.id);
    return { cancelled: false, deps: {
      ...deps, activeModelId: candidate.id, activeModel: candidate,
      activeModelInfo: { isRemote: false, model: candidate, modelId: candidate.id, modelName: candidate.name },
      hasActiveModel: true, hasTextModel: true, supportsToolCalling: capabilities.tools,
      settings: { ...deps.settings, ...useAppStore.getState().settings },
      ensureModelLoaded: async () => {
        if (isModelReady(candidate)) return { ok: true };
        try { await activeModelService.loadTextModel(candidate.id); }
        catch (error) { return { ok: false, reason: 'load-threw', detail: String(error) }; }
        return isModelReady(candidate) ? { ok: true } : { ok: false, reason: 'load-threw' };
      },
    } as T };
  }).catch((error): Result<T> => {
    logger.warn('[TextRoute] Could not complete the model switch:', error);
    // Do not proceed using a stale selection after a manual switch or cancelled turn.
    return stillCurrent() ? { cancelled: false, deps } : { cancelled: true };
  }).finally(() => { switching = false; });
}
