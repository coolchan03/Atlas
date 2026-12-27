/**
 * One list of tools that need an API key or token before they can run. The Tools screen uses it to block
 * switches until the key exists and to show the real page where the person gets the key; the chat tool
 * filter uses it so an old saved tool choice cannot send a keyed tool after its key is gone.
 */
import { useSyncExternalStore } from 'react';
import { GITHUB_TOOL_SPECS } from '../github/githubToolSpecs';
import { getGitHubTokenReady, subscribeGitHubToken } from '../github/githubToken';
import { useXSearchSettings } from './xSearch';

export type ToolKeyKind = 'xai' | 'github';

export interface ToolKeyRequirement {
  kind: ToolKeyKind;
  /** Name of the credential in plain words. */
  label: string;
  /** Name of the service that issues the key. */
  service: string;
  /** HTTPS page where the person can make a key or token. */
  getKeyUrl: string;
  /** Text for the link that opens the key page. */
  getKeyLabel: string;
  /** Where in Atlantis the person adds the key. */
  setupHint: string;
}

export interface ToolKeyState {
  xaiKey: boolean;
  githubToken: boolean;
}

export const XAI_KEY_URL = 'https://console.x.ai';
export const GITHUB_TOKEN_URL = 'https://github.com/settings/tokens';

const XAI_REQUIREMENT: ToolKeyRequirement = {
  kind: 'xai',
  label: 'xAI API key',
  service: 'xAI',
  getKeyUrl: XAI_KEY_URL,
  getKeyLabel: 'Get xAI API key',
  setupHint: 'Add it under Web search settings on the Default tools screen.',
};

const GITHUB_REQUIREMENT: ToolKeyRequirement = {
  kind: 'github',
  label: 'GitHub token',
  service: 'GitHub',
  getKeyUrl: GITHUB_TOKEN_URL,
  getKeyLabel: 'Get GitHub token',
  setupHint: 'Add it in Settings > GitHub.',
};

const GITHUB_TOOL_IDS = new Set(GITHUB_TOOL_SPECS.map((tool) => tool.id));

/** The credential a tool needs, or null when the tool runs without a key. */
export function toolKeyRequirement(toolId: string): ToolKeyRequirement | null {
  if (toolId === 'x_search') return XAI_REQUIREMENT;
  if (GITHUB_TOOL_IDS.has(toolId)) return GITHUB_REQUIREMENT;
  return null;
}

/** True when this tool cannot run until the person adds a key or token. */
export function toolNeedsKey(toolId: string): boolean {
  return toolKeyRequirement(toolId) !== null;
}

/** Current readiness from the live stores. Safe to call outside React. */
export function currentToolKeyState(): ToolKeyState {
  return {
    xaiKey: useXSearchSettings.getState().apiKey.trim().length > 0,
    githubToken: getGitHubTokenReady(),
  };
}

/** Reactive readiness for components. Re-renders when the xAI key or GitHub token changes. */
export function useToolKeyState(): ToolKeyState {
  const xaiKey = useXSearchSettings((state) => state.apiKey.trim().length > 0);
  const githubToken = useSyncExternalStore(subscribeGitHubToken, getGitHubTokenReady, getGitHubTokenReady);
  return { xaiKey, githubToken };
}

/** True when the tool's key is present. Tools that need no key are always ready. */
export function isToolKeyReady(toolId: string, state: ToolKeyState = currentToolKeyState()): boolean {
  const requirement = toolKeyRequirement(toolId);
  if (!requirement) return true;
  return requirement.kind === 'xai' ? state.xaiKey : state.githubToken;
}

/** Ids from a list that cannot run yet because their key is missing, without duplicates. */
export function blockedToolKeyRequirements(toolIds: readonly string[], state: ToolKeyState): ToolKeyRequirement[] {
  const seen = new Set<ToolKeyKind>();
  const out: ToolKeyRequirement[] = [];
  for (const id of toolIds) {
    if (isToolKeyReady(id, state)) continue;
    const requirement = toolKeyRequirement(id);
    if (!requirement || seen.has(requirement.kind)) continue;
    seen.add(requirement.kind);
    out.push(requirement);
  }
  return out;
}
