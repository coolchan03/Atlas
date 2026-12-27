/**
 * Live runtime facts for tools (audit A02). The execution boundary checks offline, model, permission and local/workspace
 * storage facts from the shared runtimeTruth probes. Offered-tool lists read the cached subset that is safe to inspect
 * in a render: offline state. No probe result is invented; missing facts stay undefined so they do not block by guesswork.
 */
import type { BuildTarget } from './capabilities';
import type { ToolRuntimeState } from './toolAvailability';
import { probeLocalStorage, probeWorkspaceStorage, readModelReady, readRuntimeFacts } from './runtimeTruth';

const PERMISSION_OPS = ['camera', 'microphone', 'location', 'device-calendar', 'screen-control'] as const;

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
  const [local, workspace] = await Promise.all([probeLocalStorage(), probeWorkspaceStorage()]);
  state.storage = { local, workspace };
  return state;
}
