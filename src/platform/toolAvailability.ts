/**
 * Explicit dependencies for every executable tool (audit A02). All tools are registered in toolManifest.ts with
 * platform operations, a runtime adapter and runtime prerequisites. The model tool list, the Tools screens, the
 * search palette and the execution boundary all read this table. An undocumented executable tool fails closed:
 * toolAvailableOnTarget() and toolReady() return false and toolUnavailableReason() explains that it is blocked.
 */
import { capabilityFor, type BuildTarget, type OperationId } from './capabilities';
import {
  TOOL_MANIFEST, declaredToolIds, toolManifest, type ToolApiKey, type ToolHost, type ToolPermission, type ToolRequirement,
  type ToolStorage,
} from './toolManifest';

/** Kept as the single manifest table so the release provenance matrix and all callers read the same metadata. */
export const TOOL_REQUIREMENTS: Record<string, ToolRequirement> = TOOL_MANIFEST;

export type { ToolApiKey, ToolHost, ToolPermission, ToolRequirement, ToolStorage } from './toolManifest';
export { declaredToolIds, isToolDeclared, toolManifest } from './toolManifest';

export interface ToolRuntimeState {
  /** Live key presence from the credential store. Missing entries fail closed for keyed tools. */
  apiKeys?: Partial<Record<ToolApiKey, boolean>>;
  /** Explicit host bridge presence. Undefined falls back to the live `atlasHost` bridge when checkHost is true. */
  hosts?: Partial<Record<ToolHost, boolean>>;
  /** Enforce the runtime adapter's host bridge requirement at execution time. */
  checkHost?: boolean;
  /** Optional live facts. Undefined means not checked; false blocks the tool with a plain reason. */
  network?: boolean;
  model?: boolean;
  permissions?: Partial<Record<ToolPermission, boolean>>;
  storage?: Partial<Record<ToolStorage, boolean>>;
}

const KEY_HINTS: Record<ToolApiKey, { label: string; setup: string }> = {
  xai: { label: 'xAI API key', setup: 'Add an xAI API key under Default tools > Web search.' },
  github: { label: 'GitHub token', setup: 'Add a GitHub token in Settings > GitHub.' },
};

function bridgeHostPresent(host: ToolHost): boolean {
  const bridge = (globalThis as {
    atlasHost?: { ext?: unknown; shell?: { run?: unknown }; db?: { query?: unknown } };
  }).atlasHost;
  if (!bridge) return false;
  if (host === 'desktop-shell') return typeof bridge.shell?.run === 'function';
  if (host === 'desktop-db') return typeof bridge.db?.query === 'function';
  // Screen control and desktop helpers both go through the trusted extras bridge (atlasHost.ext).
  return typeof bridge.ext === 'function';
}

function hostBlockedReason(toolId: string, manifest: ToolRequirement, runtime: ToolRuntimeState): string | undefined {
  const host = manifest.host;
  if (!host) return undefined;
  const explicit = runtime.hosts?.[host];
  if (explicit === true) return undefined;
  if (explicit === undefined && !runtime.checkHost) return undefined;
  if (explicit === false || (explicit === undefined && !bridgeHostPresent(host))) {
    return `This build cannot run the ${toolId} tool. The Windows desktop host bridge is not connected. Use the installed Windows app.`;
  }
  return undefined;
}

function apiKeyBlockedReason(toolId: string, manifest: ToolRequirement, runtime: ToolRuntimeState): string | undefined {
  for (const key of manifest.apiKeys ?? []) {
    if (runtime.apiKeys?.[key] === true) continue;
    const hint = KEY_HINTS[key];
    return `This build cannot run the ${toolId} tool. The ${hint.label} is missing. ${hint.setup}`;
  }
  return undefined;
}

function runtimeBlockedReason(toolId: string, manifest: ToolRequirement, runtime: ToolRuntimeState): string | undefined {
  if (manifest.requiresNetwork && runtime.network === false) {
    return `This build cannot run the ${toolId} tool. The device is offline and this tool needs the internet.`;
  }
  if (manifest.requiresModel && runtime.model === false) {
    return `This build cannot run the ${toolId} tool. Load a model or connect a remote provider first.`;
  }
  for (const permission of manifest.permissions ?? []) {
    if (runtime.permissions?.[permission] === false) {
      if (permission === 'screen-control') {
        return `This build cannot run the ${toolId} tool. Screen control is off. Turn on Screen control in the chat and approve the host grant.`;
      }
      return `This build cannot run the ${toolId} tool. The ${permission} permission is not granted. Allow it in Settings or when the system asks.`;
    }
  }
  for (const storage of manifest.storage ?? []) {
    if (runtime.storage?.[storage] === false) {
      return `This build cannot run the ${toolId} tool. The ${storage} storage is not available.`;
    }
  }
  return undefined;
}

/** Operation ids a declared tool needs; an undocumented tool returns an empty list and is blocked elsewhere. */
export function toolOperations(toolId: string): OperationId[] {
  return toolManifest(toolId)?.operations ?? [];
}

/**
 * True when the build target has every platform operation this tool needs and the tool is documented. Unknown
 * tools fail closed. `needs-setup` is not enough for a tool; the host and key checks run at execution time.
 */
export function toolAvailableOnTarget(toolId: string, target: BuildTarget): boolean {
  const manifest = toolManifest(toolId);
  if (!manifest) return false;
  return manifest.operations.every((operation) => capabilityFor(operation, target).status === 'available');
}

/** Ids of every declared tool that needs a platform operation. */
export function platformToolIds(): string[] {
  return Object.keys(TOOL_REQUIREMENTS).filter((id) => TOOL_REQUIREMENTS[id].operations.length > 0);
}

/** Tools this build cannot use, with a plain reason. Unknown ids are not iterated; callers check them directly. */
export function unavailableToolIds(target: BuildTarget): string[] {
  return Object.keys(TOOL_REQUIREMENTS).filter((id) => !toolAvailableOnTarget(id, target));
}

/**
 * Plain-English reason a tool cannot run on this build, or undefined when its declared needs are met. Undocumented
 * tools fail closed. With a runtime state, key and host adapter requirements are also checked. The execution
 * boundary calls this again when a call arrives, even if a stale list still named the tool.
 */
export function toolUnavailableReason(
  toolId: string,
  target: BuildTarget,
  runtime: ToolRuntimeState = {},
): string | undefined {
  const manifest = toolManifest(toolId);
  if (!manifest) {
    return `This build cannot run the ${toolId} tool. The tool is not declared in the tool manifest, so it is blocked.`;
  }
  for (const operation of manifest.operations) {
    const cap = capabilityFor(operation, target);
    if (cap.status !== 'available') {
      const next = cap.action ? ` ${cap.action}` : '';
      return `This build cannot run the ${toolId} tool. ${cap.reason}${next}`;
    }
  }
  return runtimeBlockedReason(toolId, manifest, runtime)
    ?? hostBlockedReason(toolId, manifest, runtime)
    ?? apiKeyBlockedReason(toolId, manifest, runtime);
}

/** True only when the tool is declared and every platform, API-key and host requirement is ready. Fail closed. */
export function toolReady(toolId: string, target: BuildTarget, runtime: ToolRuntimeState = {}): boolean {
  return toolUnavailableReason(toolId, target, runtime) === undefined;
}

/** Platform and host ready, ignoring API keys so keyed tools stay visible for setup. Used by every offered-tool list. */
export function toolHostReady(toolId: string, target: BuildTarget, runtime: ToolRuntimeState = {}): boolean {
  return toolUnavailableReason(toolId, target, {
    apiKeys: { xai: true, github: true }, checkHost: true, ...runtime,
  }) === undefined;
}

/**
 * Dependency ids for a tool, for action-graph or audit displays. Undocumented tools return an empty list and fail
 * closed through toolUnavailableReason(); the returned ids are all declared graph nodes.
 */
export function toolDependencyIds(toolId: string): string[] {
  const manifest = toolManifest(toolId);
  if (!manifest) return [];
  const ids: string[] = manifest.operations.map((operation) => `op:${operation}`);
  for (const key of manifest.apiKeys ?? []) ids.push(`api-key:${key}`);
  if (manifest.host) ids.push(`host:${manifest.host}`);
  for (const permission of manifest.permissions ?? []) ids.push(`permission:${permission}`);
  for (const storage of manifest.storage ?? []) ids.push(`storage:${storage}`);
  if (manifest.requiresNetwork) ids.push('network');
  if (manifest.requiresModel) ids.push('model:text');
  return [...new Set(ids)];
}

/** Every tool id with an explicit manifest entry (the coverage inventory uses this list). */
export function manifestToolIds(): string[] {
  return declaredToolIds();
}
