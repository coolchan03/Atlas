import { useAppStore } from '../stores/appStore';
import { useRemoteServerStore } from '../stores/remoteServerStore';
import { runBackgroundJob } from '../services/llmJobQueue';
import { activeModelService } from '../services/activeModelService';
import { askActiveModel } from '../services/activeModel';
import { providerRegistry } from '../services/providers';
import { llmService } from '../services/llm';
import { liteRTService } from '../services/litert';
import type { Ask, Turn } from './engine';
import { normalizeRoleThinking, resolveRoleRequest, type RoundtableThinkingMap } from './thinking';

/** The local text model a roundtable should use, in the same order as before: active, last, then the first downloaded. */
function localRoundtableModelId(): string | undefined {
  const { activeModelId, lastTextModelId, downloadedModels } = useAppStore.getState();
  const available = (id: string | null | undefined) => !!id && downloadedModels.some((m) => m.id === id);
  return available(activeModelId) ? activeModelId ?? undefined : available(lastTextModelId) ? lastTextModelId ?? undefined : downloadedModels[0]?.id;
}

/** The active remote server and model, when one can answer. Mirrors activeModel.ts. */
function remoteRoundtableSelection(): { serverId: string; modelId?: string } | null {
  const { activeServerId, activeRemoteTextModelId, servers, discoveredModels } = useRemoteServerStore.getState();
  if (!activeServerId) return null;
  const knownServer = servers.some((s) => s.id === activeServerId);
  if (!knownServer && !providerRegistry.hasProvider(activeServerId)) return null;
  const discovered = discoveredModels?.[activeServerId]?.[0]?.id;
  if (!activeRemoteTextModelId && !discovered && !providerRegistry.hasProvider(activeServerId)) return null;
  return { serverId: activeServerId, ...(activeRemoteTextModelId ? { modelId: activeRemoteTextModelId } : {}) };
}

export interface RoundtableModelInfo {
  mode: 'local' | 'remote';
  id?: string;
  name: string;
}

/** Which model a new roundtable will use: a downloaded local model first, then a selected remote model. */
export function roundtableModelInfo(): RoundtableModelInfo | null {
  const localId = localRoundtableModelId();
  if (localId) {
    const model = useAppStore.getState().downloadedModels.find((m) => m.id === localId);
    return { mode: 'local', id: localId, name: model?.name ?? localId };
  }
  const remote = remoteRoundtableSelection();
  if (!remote) return null;
  const state = useRemoteServerStore.getState();
  const remoteModel = (state.discoveredModels?.[remote.serverId] ?? []).find((m) => m.id === remote.modelId);
  const server = state.servers.find((s) => s.id === remote.serverId);
  const name = remoteModel?.name || remote.modelId || server?.name || 'Remote model';
  return { mode: 'remote', ...(remote.modelId ? { id: remote.modelId } : {}), name };
}

/** Plain note for the setup screen: says where role prompts go, and what to do when no model is ready. */
export function roundtableModelNote(info: RoundtableModelInfo | null): string {
  if (info?.mode === 'remote') return `Different roles take turns on your connected remote model (${info.name}). Prompts go to that provider.`;
  if (info?.mode === 'local') return `Different roles take turns on your downloaded model (${info.name}). They argue, build, attack, teach or play a story with you.`;
  return 'Download a local text model or choose a remote model before you start.';
}

export function defaultRoundtableModel(): string {
  const id = localRoundtableModelId();
  if (!id) throw new Error('Download a local text model or choose a remote model before starting a roundtable.');
  return id;
}

export function createLocalRoundtable(defaultId: string, shouldStop: () => boolean, options: { roleThinking?: RoundtableThinkingMap } = {}) {
  let requested = defaultId;
  let used: string | undefined;
  let thinking: Turn['thinking'] | undefined;
  const roleThinking = normalizeRoleThinking(options.roleThinking);
  const selection = useAppStore.getState().activeModelId;
  const original = useAppStore.getState().loadedTextModelId;
  // Changing roles selects the next model, but loading happens inside the queued call.
  // Every retry checks the actual loaded engine; the UI's chosen model never changes.
  const useModel = async (id: string | null) => { requested = id ?? defaultId; };
  const ask: Ask = (system, user, askOpts) => runBackgroundJob(async () => {
    if (shouldStop()) throw new Error('Roundtable stopped.');
    const target = requested;
    const model = useAppStore.getState().downloadedModels.find((m) => m.id === target);
    if (!model) throw new Error('A selected role model is no longer downloaded. Choose another model for this roundtable.');
    await activeModelService.loadTextModel(target, undefined, { preserveSelection: true });
    const ready = model.engine === 'litert' ? liteRTService.isModelLoaded() : llmService.isModelLoaded();
    if (!ready || useAppStore.getState().loadedTextModelId !== target) throw new Error('The requested role model did not load.');
    if (shouldStop()) throw new Error('Roundtable stopped.');
    if (model.engine === 'litert') {
      const resolved = resolveRoleRequest(roleThinking, askOpts?.roleId, { engine: 'litert' });
      thinking = resolved.status;
      const answer = await liteRTService.generateToolSelection(system, user);
      used = target;
      return answer;
    }
    const probe = llmService as unknown as { supportsThinking?: () => boolean };
    const supportsNative = typeof probe.supportsThinking === 'function' && probe.supportsThinking();
    const resolved = resolveRoleRequest(roleThinking, askOpts?.roleId, { engine: 'llama', supportsNative });
    thinking = resolved.status;
    const generationOptions = resolved.options as Parameters<typeof llmService.generateResponse>[1];
    const answer = await llmService.generateResponse([
      { id: 'rt-system', role: 'system', content: system, timestamp: 0 },
      { id: 'rt-user', role: 'user', content: user, timestamp: 0 },
    ], generationOptions);
    used = target;
    return answer;
  }, { label: 'Roundtable local model', maxWaitMs: 10 * 60_000, shouldStop });
  const restore = async () => {
    // Do not overwrite a model selection made by the person during the session.
    if (!original || useAppStore.getState().activeModelId !== selection || useAppStore.getState().loadedTextModelId === original) return;
    await runBackgroundJob(async () => {
      const state = useAppStore.getState();
      if (state.activeModelId === selection && state.downloadedModels.some((m) => m.id === original)) await activeModelService.loadTextModel(original, undefined, { preserveSelection: true });
    }, { label: 'Restore roundtable model', maxWaitMs: 10 * 60_000 });
  };
  return { ask, useModel, modelUsed: () => used, thinkingUsed: () => thinking, restore };
}

/** Remote role turns use the same active remote path as other one-off model jobs, with its key pool and fallbacks. */
export function createRemoteRoundtable(shouldStop: () => boolean) {
  let used: string | undefined;
  let thinking: Turn['thinking'] | undefined;
  const ask: Ask = (system, user) => runBackgroundJob(async () => {
    if (shouldStop()) throw new Error('Roundtable stopped.');
    const answer = await askActiveModel(
      [{ role: 'system', content: system }, { role: 'user', content: user }],
      { disableThinking: true, maxTokens: 1200 },
    );
    if (shouldStop()) throw new Error('Roundtable stopped.');
    used = answer.model;
    thinking = 'off';
    return answer.content;
  }, { label: 'Roundtable remote model', maxWaitMs: 10 * 60_000, shouldStop });
  const useModel = async (_id: string | null): Promise<void> => {};
  const restore = async (): Promise<void> => {};
  return { ask, useModel, modelUsed: () => used, thinkingUsed: () => thinking, restore };
}

export type RoundtableRunner = ReturnType<typeof createLocalRoundtable> & { mode: 'local' | 'remote' };

/** Uses a downloaded local model when one is available, otherwise the selected remote model. */
export function createRoundtable(shouldStop: () => boolean, options: { roleThinking?: RoundtableThinkingMap } = {}): RoundtableRunner {
  const localId = localRoundtableModelId();
  if (localId) return { ...createLocalRoundtable(localId, shouldStop, options), mode: 'local' };
  if (remoteRoundtableSelection()) return { ...createRemoteRoundtable(shouldStop), mode: 'remote' };
  throw new Error('Download a local text model or choose a remote model before starting a roundtable.');
}
