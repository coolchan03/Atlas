/**
 * Live runtime facts for tools (audit A02). The execution boundary checks offline, model, permission and local-storage
 * facts from the real app stores and bridges. Offered-tool lists read the cached subset that is safe to inspect in a
 * render: offline state. No probe result is invented; missing facts stay undefined so they do not block by guesswork.
 */
import type { BuildTarget } from './capabilities';
import type { ToolRuntimeState } from './toolAvailability';
import { readRuntimeFacts } from './runtimeTruth';

const PERMISSION_OPS = ['camera', 'microphone', 'location', 'device-calendar', 'screen-control'] as const;

function readModelReady(): boolean {
  try {
    const app = require('../stores/appStore') as typeof import('../stores/appStore');
    const local = app.useAppStore.getState();
    if (local.activeModelId || local.loadedTextModelId || local.downloadedModels.length > 0) return true;
    const llm = require('../services/llm') as { llmService?: { isModelLoaded?: () => boolean } };
    if (llm.llmService?.isModelLoaded?.() === true) return true;
    const lite = require('../services/litert') as { liteRTService?: { isModelLoaded?: () => boolean } };
    if (lite.liteRTService?.isModelLoaded?.() === true) return true;
    const remote = require('../stores/remoteServerStore') as typeof import('../stores/remoteServerStore');
    const state = remote.useRemoteServerStore.getState();
    const list = state.activeServerId ? (state.discoveredModels[state.activeServerId] ?? []) : [];
    return !!(state.activeServerId && state.activeRemoteTextModelId
      && (list.length === 0 || list.some((model) => model.id === state.activeRemoteTextModelId)));
  } catch {
    return false;
  }
}

function readOffline(): boolean | undefined {
  try {
    const nav = (globalThis as { navigator?: { onLine?: unknown } }).navigator;
    if (nav?.onLine === false) return true;
  } catch { /* keep checking the app store */ }
  try {
    const net = require('../services/networkStatus') as typeof import('../services/networkStatus');
    return net.useNetworkStatus.getState().offline === true;
  } catch {
    return undefined;
  }
}

/** Cheap facts for synchronous offered-tool lists: the live offline state and the host bridge check. */
export function cachedToolRuntimeState(_target: BuildTarget): ToolRuntimeState {
  const state: ToolRuntimeState = { checkHost: true };
  const offline = readOffline();
  if (offline === true) state.network = false;
  return state;
}

/** Full live facts for one tool call: model, offline, permissions and a real local-storage write/read probe. */
export async function liveToolRuntimeState(target: BuildTarget): Promise<ToolRuntimeState> {
  const state = cachedToolRuntimeState(target);
  state.model = readModelReady();
  try {
    const facts = await readRuntimeFacts(target);
    const permissions: NonNullable<ToolRuntimeState['permissions']> = { ...(state.permissions ?? {}) };
    for (const operation of PERMISSION_OPS) {
      const granted = facts[operation]?.permissionGranted;
      if (typeof granted === 'boolean') permissions[operation] = granted;
    }
    if (Object.keys(permissions).length) state.permissions = permissions;
  } catch { /* keep unknown permissions unknown */ }
  try {
    const mod = require('@react-native-async-storage/async-storage') as { default?: any } & any;
    const store = mod.default ?? mod;
    const key = `atlas.tool.storage-probe.${Date.now().toString(36)}.${Math.random().toString(36).slice(2, 8)}`;
    const value = `probe-${Date.now().toString(36)}`;
    await store.setItem(key, value);
    const read = await store.getItem(key);
    await store.removeItem(key);
    state.storage = { local: read === value };
  } catch {
    state.storage = { local: false };
  }
  return state;
}
