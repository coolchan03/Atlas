/**
 * Connected MCP tool servers. A server's tool list is cached so its tools work offline (the call itself still needs the
 * server). Tokens stay on this device in the app's own storage; private chats never send saved tool text.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { generateId } from '../utils/generateId';
import { checkServerUrl, initializeServer, listServerPrompts, listServerResources, listServerTools, mcpServerToolPrefix, type McpConnection, type McpPromptInfo, type McpResourceInfo, type McpToolInfo } from '../mcp/client';
import { forgetToolApprovalsMatching } from '../services/tools/toolApprovals';

export interface McpServer {
  id: string;
  name: string;
  /** Empty for a local (command) server. */
  url: string;
  token?: string;
  /** Local server: the program Windows starts instead of a web address. */
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  enabled: boolean;
  tools: McpToolInfo[];
  /** Resources and prompts the server offers, cached for the chat and the screen. */
  resources?: McpResourceInfo[];
  prompts?: McpPromptInfo[];
  /** 'new' = not checked yet, 'ok' = last check worked, 'error' = last check failed (see error). */
  status: 'new' | 'ok' | 'error';
  error?: string;
  updatedAt?: number;
}

interface McpState {
  servers: McpServer[];
  /** Adds a server (a web address, or a local command in the Windows app) and checks it. Returns the new id. */
  addServer: (input: McpServerInput) => Promise<string>;
  /** Adds several servers from an imported config, then checks each. */
  addServers: (inputs: McpServerInput[]) => Promise<string[]>;
  removeServer: (id: string) => void;
  setEnabled: (id: string, enabled: boolean) => Promise<void>;
  /** Changes or removes the token, clears every saved approval for this server's tools, then checks the server again. */
  setToken: (id: string, token?: string) => Promise<void>;
  /** Asks the server for its current tool list; keeps the old list if the check fails. */
  refreshServer: (id: string) => Promise<void>;
  refreshAll: () => Promise<void>;
}

export interface McpServerInput { name: string; url?: string; token?: string; command?: string; args?: string[]; env?: Record<string, string> }

/** The connection details for a saved server: a program to start, or a web address with its optional token. */
export function connectionFor(server: McpServer): McpConnection {
  if (server.command) return { url: '', stdio: { command: server.command, args: server.args ?? [], env: server.env } };
  return { url: server.url, token: server.token };
}

const patch = (servers: McpServer[], id: string, changes: Partial<McpServer>): McpServer[] =>
  servers.map((s) => (s.id === id ? { ...s, ...changes } : s));

export const useMcpStore = create<McpState>()(persist((set, get) => ({
  servers: [],
  addServer: async ({ name, url, token, command, args, env }) => {
    const cleanName = name.trim().slice(0, 60) || 'MCP server';
    const local = (command || '').trim();
    if (!local && !(url || '').trim()) throw new Error('Give the server a name and either a web address or a local command.');
    const server: McpServer = local
      ? { id: generateId(), name: cleanName, url: '', command: local, args: args ?? [], env, enabled: true, tools: [], resources: [], prompts: [], status: 'new' }
      : { id: generateId(), name: cleanName, url: checkServerUrl(url || ''), token: token?.trim() || undefined, enabled: true, tools: [], resources: [], prompts: [], status: 'new' };
    set((s) => ({ servers: [...s.servers, server] }));
    await get().refreshServer(server.id);
    return server.id;
  },
  addServers: async (inputs) => {
    const ids: string[] = [];
    for (const input of inputs) {
      try { ids.push(await get().addServer(input)); } catch { /* one bad entry does not stop the rest */ }
    }
    return ids;
  },
  removeServer: (id) => {
    const server = get().servers.find((s) => s.id === id);
    // Saved approvals must not carry over to a later server that happens to reuse this name.
    if (server) {
      const prefix = mcpServerToolPrefix(server.name);
      forgetToolApprovalsMatching((tool) => tool.startsWith(prefix));
    }
    set((s) => ({ servers: s.servers.filter((x) => x.id !== id) }));
  },
  setEnabled: async (id, enabled) => {
    set((s) => ({ servers: patch(s.servers, id, enabled ? { enabled } : { enabled, status: 'new', error: undefined }) }));
    if (enabled) await get().refreshServer(id);
  },
  setToken: async (id, token) => {
    const server = get().servers.find((s) => s.id === id);
    if (!server) return;
    const next = token?.trim() || undefined;
    if (next === server.token) return;
    const prefix = mcpServerToolPrefix(server.name);
    forgetToolApprovalsMatching((tool) => tool.startsWith(prefix));
    set((s) => ({ servers: patch(s.servers, id, { token: next, status: 'new', error: undefined }) }));
    await get().refreshServer(id);
  },
  refreshServer: async (id) => {
    const server = get().servers.find((s) => s.id === id);
    if (!server) return;
    try {
      const connection = connectionFor(server);
      await initializeServer(connection);
      const tools = await listServerTools(connection);
      const [resources, prompts] = await Promise.all([listServerResources(connection), listServerPrompts(connection)]);
      set((s) => ({ servers: patch(s.servers, id, { tools, resources, prompts, status: 'ok', error: undefined, updatedAt: Date.now() }) }));
    } catch (e) {
      set((s) => ({ servers: patch(s.servers, id, { status: 'error', error: String((e as Error)?.message || e) }) }));
    }
  },
  refreshAll: async () => {
    for (const server of get().servers.filter((s) => s.enabled)) await get().refreshServer(server.id);
  },
}), {
  name: 'atlas-mcp-servers',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ servers: s.servers }),
}));
