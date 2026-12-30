/**
 * The Connections manager shared by the hub, agents, projects and automations. It puts each catalog item in one of
 * three honest groups (Installed, Available, Needs setup), says what data leaves the device and which agents can use
 * an action. Search returns only the matching action definitions, so a small model does not receive every schema.
 */
import { CONNECTION_ENTRIES, type ConnectionEntry } from './connectionCatalog';
import { isScreenShown, type BuildTarget } from '../platform/featureSupport';
import type { McpServer } from '../stores/mcpStore';
import type { ExtensionHook } from '../extensions/hookStore';
import { API_TEMPLATES } from '../integrations/apiConnectors';

export type ConnectionStatus = 'installed' | 'available' | 'needs-setup';
export type ConnectionAgent = 'chat' | 'agent' | 'skills' | 'projects' | 'automations';

export interface ConnectionManagerAction {
  id: string;
  label: string;
  description: string;
  source: 'mcp' | 'template' | 'catalog' | 'hook';
  ownerId: string;
  ownerTitle: string;
  dataLeavesDevice: boolean;
  agents: ConnectionAgent[];
  projectId?: string | null;
  definition?: unknown;
}

export interface ConnectionManagerItem {
  id: string;
  title: string;
  description: string;
  category: ConnectionEntry['category'];
  screen: string;
  params?: object;
  status: ConnectionStatus;
  reason: string;
  dataLeavesDevice: boolean;
  agents: ConnectionAgent[];
  projectId?: string | null;
}

export interface ConnectionsManager {
  sections: Record<ConnectionStatus, ConnectionManagerItem[]>;
  actions: ConnectionManagerAction[];
}

export interface ConnectionManagerInput {
  entries?: readonly ConnectionEntry[];
  mcpServers?: McpServer[];
  hooks?: ExtensionHook[];
  platform?: string;
  /** Live credential readiness by catalog entry id, when known. False moves an installed item to Needs setup. */
  credentialsReady?: Partial<Record<string, boolean>>;
}

const isWindows = (platform?: string) => platform === 'windows' || platform === 'win32';
const WINDOWS_ONLY = new Set(['mcp-local-command', 'hooks', 'local-api', 'sandbox-backends']);

/** Whether this version can use the connection at all. One it cannot is not listed. */
export function entryRunsOn(entry: ConnectionEntry, platform?: string): boolean {
  if (!platform) return true;
  if (WINDOWS_ONLY.has(entry.id) && !isWindows(platform)) return false;
  return isScreenShown(entry.screen, isWindows(platform) ? 'windows' : (platform as BuildTarget));
}

function mcpFor(servers: McpServer[], entryId: string): McpServer[] {
  if (entryId === 'mcp-local-command') return servers.filter((server) => !!server.command);
  if (entryId === 'mcp-oauth') return servers.filter((server) => !server.command && !!server.oauth);
  if (entryId === 'mcp-no-key') return servers.filter((server) => !server.command && !server.token && !server.oauth);
  return [];
}

function stateFor(entry: ConnectionEntry, input: Required<Pick<ConnectionManagerInput, 'entries' | 'mcpServers' | 'hooks'>> & ConnectionManagerInput): { status: ConnectionStatus; reason: string } {
  if (entry.screen === 'McpServers') {
    const servers = mcpFor(input.mcpServers, entry.id);
    if (servers.length > 0) {
      const good = servers.find((server) => server.enabled && server.status === 'ok');
      if (good) return { status: 'installed', reason: `Connected with ${good.tools?.length ?? 0} actions.` };
      const broken = servers.find((server) => server.enabled || server.status === 'error');
      if (broken) return { status: 'needs-setup', reason: broken.error || 'The server needs a check or sign-in.' };
      return { status: 'needs-setup', reason: 'The server is saved but switched off. Turn it on after setup.' };
    }
    if (input.mcpServers.some((server) => server.enabled && server.status === 'ok')) return { status: 'available', reason: 'Other MCP servers are connected. Add this kind when you need it.' };
    return { status: 'available', reason: 'Ready to add a server.' };
  }
  if (entry.id === 'hooks') {
    const hooks = input.hooks ?? [];
    if (hooks.length > 0) {
      return hooks.some((hook) => hook.enabled)
        ? { status: 'installed', reason: `${hooks.filter((hook) => hook.enabled).length} hook(s) on.` }
        : { status: 'needs-setup', reason: 'Hooks are saved but all are off.' };
    }
    return { status: 'available', reason: 'Ready to add a hook or webhook rule.' };
  }
  const ready = input.credentialsReady?.[entry.id];
  if (ready === false) return { status: 'needs-setup', reason: 'Add the missing key or sign in before use.' };
  return { status: 'available', reason: 'Not installed yet. Open setup to add it.' };
}

function agentsForEntry(entry: ConnectionEntry): ConnectionAgent[] {
  if (entry.id === 'hooks') return ['automations'];
  if (entry.category === 'local') return ['chat', 'agent', 'skills', 'projects', 'automations'];
  return ['chat', 'agent', 'skills', 'projects'];
}

function actionsFor(input: Required<Pick<ConnectionManagerInput, 'mcpServers' | 'hooks'>> & ConnectionManagerInput, items: ConnectionManagerItem[]): ConnectionManagerAction[] {
  const out: ConnectionManagerAction[] = [];
  for (const server of input.mcpServers) {
    if (!server.enabled) continue;
    const scope = server.projectId ?? null;
    for (const tool of server.tools ?? []) {
      if ((server.disabledTools ?? []).includes(tool.name)) continue;
      out.push({
        id: `mcp:${server.id}:${tool.name}`, label: tool.name, description: tool.description || tool.name,
        source: 'mcp', ownerId: server.id, ownerTitle: server.name,
        dataLeavesDevice: !server.command, agents: ['chat', 'agent', 'skills', 'projects'], projectId: scope, definition: tool,
      });
    }
  }
  for (const template of API_TEMPLATES) {
    for (const action of template.actions) {
      out.push({
        id: `template:${template.id}:${action.id}`, label: action.name, description: template.description,
        source: 'template', ownerId: template.id, ownerTitle: template.name,
        dataLeavesDevice: template.auth !== 'none' || /^https?:/i.test(template.baseUrl), agents: ['chat', 'agent', 'projects'], projectId: null,
        definition: action,
      });
    }
  }
  for (const hook of input.hooks) {
    out.push({
      id: `hook:${hook.id}`, label: hook.name, description: `Runs on ${hook.event}`, source: 'hook', ownerId: hook.id,
      ownerTitle: hook.name, dataLeavesDevice: false, agents: ['automations'], projectId: null, definition: { event: hook.event, matcher: hook.matcher },
    });
  }
  for (const item of items) {
    out.push({
      id: `catalog:${item.id}`, label: item.title, description: item.description, source: 'catalog', ownerId: item.id,
      ownerTitle: item.title, dataLeavesDevice: item.dataLeavesDevice, agents: item.agents, projectId: item.projectId ?? null,
      definition: { screen: item.screen, status: item.status },
    });
  }
  return out;
}

/** Builds the three sections and the searchable action list from the catalog and live stores. Pure. */
export function buildConnectionsManager(input: ConnectionManagerInput = {}): ConnectionsManager {
  const entries = (input.entries ?? CONNECTION_ENTRIES).filter((entry) => entryRunsOn(entry, input.platform));
  const full = { ...input, entries, mcpServers: input.mcpServers ?? [], hooks: input.hooks ?? [] };
  const sections: Record<ConnectionStatus, ConnectionManagerItem[]> = { installed: [], available: [], 'needs-setup': [] };
  const items: ConnectionManagerItem[] = entries.map((entry) => {
    const state = stateFor(entry, full);
    const item: ConnectionManagerItem = {
      id: entry.id, title: entry.title, description: entry.description, category: entry.category,
      screen: entry.screen, ...(entry.params ? { params: entry.params } : {}), status: state.status, reason: state.reason,
      dataLeavesDevice: entry.category !== 'local', agents: agentsForEntry(entry), projectId: null,
    };
    sections[state.status].push(item);
    return item;
  });
  return { sections, actions: actionsFor(full, items) };
}

/** Searches action names and descriptions and returns only the matching definitions. Pure. */
export function searchConnectionActions(manager: ConnectionsManager, query: string, filter: { projectId?: string | null; includeGlobal?: boolean } = {}): ConnectionManagerAction[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const scopeId = filter.projectId ?? null;
  return manager.actions.filter((action) => {
    if (action.projectId && action.projectId !== scopeId) return false;
    if (action.projectId === null && filter.projectId && filter.includeGlobal === false) return false;
    if (!words.length) return true;
    const haystack = `${action.label} ${action.description} ${action.ownerTitle}`.toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}
