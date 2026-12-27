/**
 * Actual capability and privacy state (audit H10). Shows which model answers (local or remote), what works
 * without internet, which accounts are connected, which platform tools are unavailable here and what the
 * enabled tools may read, change, run or send. Tools this build cannot use are never listed as available.
 */
import { unavailableOperations, type BuildTarget } from '../platform/featureSupport';
import { unavailableToolIds } from '../platform/toolAvailability';
import { classifyTool } from '../services/tools/toolPolicy';

/** Tools that need the Windows desktop host. */
export const DESKTOP_TOOL_IDS: string[] = [
  'screen_look', 'screen_launch', 'screen_focus', 'screen_window', 'screen_click', 'screen_type', 'screen_key',
  'screen_scroll', 'screen_wait', 'screen_drag', 'screen_clipboard', 'run_shell', 'open_in_vscode',
];

export interface CapabilityInput {
  target: BuildTarget;
  loadedModel?: { name: string; kind: 'local' | 'remote' } | null;
  remoteServers?: Array<{ name: string; connected: boolean }>;
  /** Tool names the model may use in this session, when known. */
  toolIds?: string[];
  projectKnowledge?: boolean;
}

export interface SessionCapabilities {
  model: { kind: 'local' | 'remote' | 'none'; label: string; privacy: string };
  offlineReady: string[];
  connected: Array<{ name: string; connected: boolean; label: string }>;
  platformOnly: string[];
  /** Platform operations that are not available on this build at all. */
  unavailableOperations: string[];
  /** Operations that work after the person downloads a model, grants a permission or connects hardware. */
  needsSetup: Array<{ operation: string; reason: string; action: string }>;
  permissions: { read: string[]; modify: string[]; execute: string[]; send: string[] };
  limitations: string[];
  summary: string;
}

/** Tool names this build cannot use, from the same capability registry that filters the tool list. Pure. */
export function unavailableToolsFor(target: BuildTarget): string[] {
  return unavailableToolIds(target);
}

/** Plain sentences about platform limits on this build. Pure. */
export function platformLimitations(target: BuildTarget): string[] {
  if (target === 'web') {
    return [
      'This web build cannot press buttons or fill forms on a site: there is no built-in browser here. Use web search, read page and deep research instead.',
      'Desktop screen and shell control need the Windows app.',
      'Phone calendar, sensors and Android device tools need the Android app.',
    ];
  }
  if (target === 'windows') {
    return ['Phone sensors, the phone calendar and Android-only tools need the Android app.'];
  }
  return ['Desktop screen, shell commands and desktop apps need the Windows app.'];
}

function modelState(model: CapabilityInput['loadedModel']): SessionCapabilities['model'] {
  if (!model) {
    return { kind: 'none', label: 'No model is loaded', privacy: 'No reply can be made until a local or remote model is chosen.' };
  }
  if (model.kind === 'local') {
    return { kind: 'local', label: `${model.name} (local model on this device)`, privacy: 'Prompts and replies stay on this device for this model.' };
  }
  return { kind: 'remote', label: `${model.name} (remote model)`, privacy: 'Prompts, relevant context and tool results go to the remote server for this model.' };
}

function offlineFeatures(input: CapabilityInput): string[] {
  const out: string[] = ['Saved chats, projects, files and skills'];
  if (input.loadedModel?.kind === 'local') out.push('Chat replies with the loaded local model');
  if (input.projectKnowledge) out.push('Search in saved project documents');
  out.push('Work center, tool audit and draft recovery');
  return out;
}

function permissionsFor(toolIds: string[] | undefined, available: Set<string>): SessionCapabilities['permissions'] {
  const groups: SessionCapabilities['permissions'] = { read: [], modify: [], execute: [], send: [] };
  for (const tool of toolIds ?? []) {
    if (!available.has(tool)) continue;
    const risk = classifyTool(tool);
    if (risk === 'read' || risk === 'network' || risk === 'sensitive-read') groups.read.push(tool);
    else if (risk === 'edit' || risk === 'write') groups.modify.push(tool);
    else if (risk === 'execute') groups.execute.push(tool);
    else groups.send.push(tool);
  }
  return groups;
}

function capabilitySummary(input: CapabilityInput, model: SessionCapabilities['model'], target: BuildTarget): string {
  const where = target === 'windows' ? 'the Windows app' : target === 'web' ? 'the web build' : 'the Android app';
  const modelLine = model.kind === 'none' ? 'No model is loaded.' : model.kind === 'local' ? 'A local model answers on this device.' : 'A remote model answers.';
  return `${where}: ${modelLine}`;
}

/** Build the capability and privacy report. Pure. */
export function buildCapabilities(input: CapabilityInput): SessionCapabilities {
  const model = modelState(input.loadedModel);
  const unavailable = unavailableToolsFor(input.target);
  const operations = unavailableOperations(input.target);
  const needsSetup = operations.filter((entry) => entry.status === 'needs-setup').map((entry) => ({ operation: entry.operation, reason: entry.reason, action: entry.action }));
  const unavailableOperationsList = operations.filter((entry) => entry.status === 'unavailable').map((entry) => entry.operation);
  const available = new Set((input.toolIds ?? []).filter((tool) => !unavailable.includes(tool)));
  const connected = (input.remoteServers ?? []).map((server) => ({
    name: server.name,
    connected: server.connected,
    label: `${server.name}: ${server.connected ? 'connected' : 'not connected'}`,
  }));
  const limitations = [...platformLimitations(input.target)];
  if (model.kind === 'none') limitations.unshift('No model is loaded: replies and tool use are unavailable.');
  if (model.kind === 'remote') limitations.push('Without internet, the remote model cannot answer; local tools and saved work stay available.');
  if (input.toolIds && input.toolIds.length > 0) {
    const permissions = permissionsFor(input.toolIds, available);
    if (permissions.modify.length + permissions.execute.length + permissions.send.length === 0) {
      limitations.push('No enabled tool can change files, run commands or send anything.');
    }
  }
  return {
    model,
    offlineReady: offlineFeatures(input),
    connected,
    platformOnly: unavailable,
    unavailableOperations: unavailableOperationsList,
    needsSetup,
    permissions: permissionsFor(input.toolIds, available),
    limitations,
    summary: capabilitySummary(input, model, input.target),
  };
}

/** Read the live capability state from the app stores. Never throws when a store is not ready. */
export function liveCapabilities(): SessionCapabilities {
  const { currentTarget } = require('../platform/featureSupport') as typeof import('../platform/featureSupport');
  const target = currentTarget();
  let loadedModel: CapabilityInput['loadedModel'] = null;
  try {
    const app = (require('../stores/appStore') as typeof import('../stores/appStore')).useAppStore.getState();
    const remote = (require('../stores/remoteServerStore') as typeof import('../stores/remoteServerStore')).useRemoteServerStore.getState();
    const local = app.loadedTextModelId ? app.downloadedModels.find((m) => m.id === app.loadedTextModelId) : undefined;
    if (local) loadedModel = { name: local.name || local.id, kind: 'local' };
    else if (remote.activeRemoteTextModelId) {
      const server = remote.servers.find((s) => s.id === remote.activeServerId);
      const model = (remote.discoveredModels[remote.activeServerId ?? ''] ?? []).find((m) => m.id === remote.activeRemoteTextModelId);
      loadedModel = { name: model?.name || remote.activeRemoteTextModelId, kind: 'remote' };
      void server;
    }
  } catch { /* app stores not ready */ }
  let remoteServers: CapabilityInput['remoteServers'] = [];
  try {
    const remote = (require('../stores/remoteServerStore') as typeof import('../stores/remoteServerStore')).useRemoteServerStore.getState();
    remoteServers = remote.servers.map((server) => ({
      name: server.name || 'Remote server',
      connected: (remote.discoveredModels[server.id] ?? []).length > 0,
    }));
  } catch { /* remote stores not ready */ }
  let toolIds: string[] = [];
  try {
    const registry = require('../services/tools/registry') as typeof import('../services/tools/registry');
    const { toolOfferedHere } = require('../services/tools/shellTool') as typeof import('../services/tools/shellTool');
    toolIds = registry.AVAILABLE_TOOLS.filter((tool) => !tool.hidden && toolOfferedHere(tool)).map((tool) => tool.name);
  } catch { /* tool registry not ready */ }
  return buildCapabilities({ target, loadedModel, remoteServers, toolIds, projectKnowledge: true });
}
