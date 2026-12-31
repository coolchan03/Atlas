/**
 * Connected MCP tool servers. A server's tool list is cached so its tools work offline (the call itself still needs the
 * server). Tokens are kept in secure storage (OS Keychain), never in plain saved settings. The saved GitHub token
 * is reused only by a server that asks for it and only while the person allows it (audit NBUG-14).
 */
import { uniqueName } from '../utils/uniqueName';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Linking } from 'react-native';
import { generateId } from '../utils/generateId';
import { cacheAccessToken, checkServerUrl, initializeServer, listServerPrompts, listServerResources, listServerTools, mcpModelToolName, mcpServerToolPrefix, type McpConnection, type McpPromptInfo, type McpResourceInfo, type McpToolInfo } from '../mcp/client';
import { completeMcpOAuth, refreshOAuthAccessToken, startMcpOAuth, type McpOAuthInfo } from '../mcp/oauth';
import { forgetToolApprovalsMatching } from '../services/tools/toolApprovals';
import { catalogEntryForUrl } from '../mcp/catalog';
import { mcpServerCredentialNeed } from '../services/mcp/credentialGate';
import {
  clearIntegrationToken, grantCredentialReuse, loadIntegrationToken, resolveCredentialToken, revokeCredentialReuse,
  saveIntegrationToken, type IntegrationCredentialRef,
} from '../integrations/credentials';

export interface McpServer {
  id: string;
  name: string;
  /** Empty for a local (command) server. */
  url: string;
  token?: string;
  /** Extra HTTP headers from an imported config (for servers that need an API key or a custom header). */
  headers?: Record<string, string>;
  /** OAuth sign-in details when the server uses browser sign-in instead of a fixed token. */
  oauth?: McpOAuthInfo;
  /** Local server: the program Windows starts instead of a web address. */
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  /** A secure stored credential this server may reference instead of keeping its own token. */
  credentialRef?: IntegrationCredentialRef;
  /** When set, this server's tools are offered and run only in this project. */
  projectId?: string;
  /** True only while the person allows this server to use the referenced secure token. */
  githubReuseAllowed?: boolean;
  enabled: boolean;
  tools: McpToolInfo[];
  /** Tools of this server that the person switched off. They are left out of chats; resources and prompts stay. */
  disabledTools?: string[];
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
  /** Turns one tool of a server on or off; turning it off also clears saved approvals for that tool. */
  setToolEnabled: (id: string, toolName: string, enabled: boolean) => void;
  /** Changes or removes the token in secure storage, clears every saved approval for this server's tools, then checks the server again. */
  setToken: (id: string, token?: string) => Promise<void>;
  /** Explicitly allows or stops this server using the secure saved GitHub token. Revoking stops use at once. */
  setGitHubReuse: (id: string, allowed: boolean) => Promise<void>;
  /** Asks the server for its current tool list; keeps the old list if the check fails. */
  refreshServer: (id: string) => Promise<void>;
  refreshAll: () => Promise<void>;
  /** Opens the browser to sign in to a web server that uses OAuth. */
  startSignIn: (id: string) => Promise<void>;
  /** Finishes browser sign-in from the atlas://mcp/oauth link; returns the server name. */
  completeOAuth: (callbackUrl: string) => Promise<string>;
}

export interface McpServerInput { name: string; url?: string; token?: string; headers?: Record<string, string>; command?: string; args?: string[]; env?: Record<string, string>; credentialRef?: IntegrationCredentialRef; projectId?: string; /** Saved switched off and not contacted, for imported lists. */ off?: boolean }

/** The connection details for a saved server: a program to start, or a web address with its optional token. */
export function connectionFor(server: McpServer): McpConnection {
  if (server.command) return { url: '', stdio: { command: server.command, args: server.args ?? [], env: server.env } };
  return { url: server.url, token: server.token, headers: server.headers, oauth: server.oauth, serverId: server.id };
}

const patch = (servers: McpServer[], id: string, changes: Partial<McpServer>): McpServer[] =>
  servers.map((s) => (s.id === id ? { ...s, ...changes } : s));

export const useMcpStore = create<McpState>()(persist((set, get) => ({
  servers: [],
  addServer: async ({ name, url, token, headers, command, args, env, credentialRef, projectId, off }) => {
    const cleanName = uniqueName(name.trim().slice(0, 60) || 'MCP server', get().servers.map((s) => s.name));
    const local = (command || '').trim();
    if (!local && !(url || '').trim()) throw new Error('Give the server a name and either a web address or a local command.');
    const id = generateId();
    const cleanToken = token?.trim() || undefined;
    if (cleanToken) await saveIntegrationToken(id, cleanToken);
    const knownRef = credentialRef ?? (catalogEntryForUrl(url)?.credential === 'github-token' ? 'github-token' : undefined);
    const scope = (projectId || '').trim() || undefined;
    const candidate: McpServer = local
      ? { id, name: cleanName, url: '', command: local, args: args ?? [], env, ...(scope ? { projectId: scope } : {}), enabled: true, tools: [], resources: [], prompts: [], status: 'new' }
      : { id, name: cleanName, url: checkServerUrl(url || ''), token: cleanToken, headers, credentialRef: knownRef, githubReuseAllowed: false, ...(scope ? { projectId: scope } : {}), enabled: true, tools: [], resources: [], prompts: [], status: 'new' };
    // A server that still needs a sign-in or key is saved switched off and is never contacted yet.
    const need = mcpServerCredentialNeed(candidate);
    const server: McpServer = need.needed || off ? { ...candidate, enabled: false } : candidate;
    set((s) => ({ servers: [...s.servers, server] }));
    if (server.enabled) await get().refreshServer(server.id);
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
    if (enabled) {
      const server = get().servers.find((s) => s.id === id);
      if (!server) return;
      const need = mcpServerCredentialNeed(server);
      if (need.needed) {
        set((s) => ({ servers: patch(s.servers, id, { enabled: false, status: 'error', error: need.note }) }));
        return;
      }
    }
    set((s) => ({ servers: patch(s.servers, id, enabled ? { enabled } : { enabled, status: 'new', error: undefined }) }));
    if (enabled) await get().refreshServer(id);
  },
  setToolEnabled: (id, toolName, enabled) => {
    const server = get().servers.find((s) => s.id === id);
    if (!server) return;
    const disabled = new Set(server.disabledTools ?? []);
    if (enabled) disabled.delete(toolName); else disabled.add(toolName);
    if (!enabled) forgetToolApprovalsMatching((tool) => tool === mcpModelToolName(server.name, toolName));
    set((s) => ({ servers: patch(s.servers, id, { disabledTools: [...disabled] }) }));
  },
  setToken: async (id, token) => {
    const server = get().servers.find((s) => s.id === id);
    if (!server) return;
    const next = token?.trim() || undefined;
    if (next === server.token) return;
    const prefix = mcpServerToolPrefix(server.name);
    forgetToolApprovalsMatching((tool) => tool.startsWith(prefix));
    if (next) await saveIntegrationToken(id, next); else await clearIntegrationToken(id);
    set((s) => ({ servers: patch(s.servers, id, { token: next, githubReuseAllowed: next ? false : server.githubReuseAllowed, oauth: undefined, status: 'new', error: undefined }) }));
    await get().refreshServer(id);
  },
  setGitHubReuse: async (id, allowed) => {
    const server = get().servers.find((s) => s.id === id);
    if (!server) return;
    const prefix = mcpServerToolPrefix(server.name);
    forgetToolApprovalsMatching((tool) => tool.startsWith(prefix));
    if (!allowed) {
      // Stop reusing the saved GitHub token at once. Keep a separate sign-in token if one exists.
      await revokeCredentialReuse(id);
      const keepOAuth = !!server.oauth?.refreshToken;
      const error = !server.token && !keepOAuth ? 'GitHub token reuse is off. Sign in, add a token, or turn it on again.' : undefined;
      set((s) => ({ servers: patch(s.servers, id, {
        credentialRef: 'github-token', githubReuseAllowed: false, token: keepOAuth ? server.token : undefined,
        oauth: keepOAuth ? server.oauth : undefined, status: error ? 'error' : 'new', error,
      }) }));
      return;
    }
    await grantCredentialReuse(id, 'github-token');
    set((s) => ({ servers: patch(s.servers, id, {
      credentialRef: 'github-token', githubReuseAllowed: true, token: undefined, oauth: undefined, status: 'new', error: undefined,
    }) }));
    await get().refreshServer(id);
  },
  refreshServer: async (id) => {
    const server = get().servers.find((s) => s.id === id);
    if (!server) return;
    try {
      let current = server;
      if (!current.command) {
        if (current.credentialRef === 'github-token' && current.githubReuseAllowed) {
          const githubToken = await resolveCredentialToken(id, 'github-token');
          if (!githubToken) throw new Error('Saved GitHub token reuse is on, but no GitHub token is saved in secure storage, or permission was turned off. Add a token in Settings > GitHub or sign in.');
          current = { ...current, token: githubToken, oauth: undefined };
        } else if (!current.token && !current.oauth) {
          const stored = await loadIntegrationToken(id);
          if (stored) current = { ...current, token: stored };
          else if (current.credentialRef === 'github-token') throw new Error('GitHub token reuse is off. Sign in, add a token, or turn on saved GitHub token reuse on this card.');
        }
      }
      if (current.oauth?.refreshToken && current.oauth.expiresAt && current.oauth.expiresAt < Date.now() + 60_000) {
        try {
          const fresh = await refreshOAuthAccessToken(current.oauth);
          current = { ...current, token: fresh.token, oauth: fresh.oauth };
          cacheAccessToken(connectionFor(current), fresh.token);
          set((s) => ({ servers: patch(s.servers, id, { token: fresh.token, oauth: fresh.oauth }) }));
        } catch { /* the connection attempt below shows the sign-in message if the token is no longer good */ }
      }
      const connection = connectionFor(current);
      await initializeServer(connection);
      const tools = await listServerTools(connection);
      const [resources, prompts] = await Promise.all([listServerResources(connection), listServerPrompts(connection)]);
      set((s) => ({ servers: patch(s.servers, id, { token: current.token, tools, resources, prompts, status: 'ok', error: undefined, updatedAt: Date.now() }) }));
    } catch (e) {
      set((s) => ({ servers: patch(s.servers, id, { status: 'error', error: String((e as Error)?.message || e) }) }));
    }
  },
  refreshAll: async () => {
    for (const server of get().servers.filter((s) => s.enabled)) await get().refreshServer(server.id);
  },
  startSignIn: async (id) => {
    const server = get().servers.find((s) => s.id === id);
    if (!server || !server.url) throw new Error('Browser sign-in works only for a web server with an address.');
    const url = await startMcpOAuth({ serverId: id, name: server.name, url: server.url });
    await Linking.openURL(url);
  },
  completeOAuth: async (callbackUrl) => {
    const done = await completeMcpOAuth(callbackUrl);
    const server = get().servers.find((s) => s.id === done.serverId);
    if (!server) throw new Error('That server was removed before sign-in finished.');
    forgetToolApprovalsMatching((tool) => tool.startsWith(mcpServerToolPrefix(server.name)));
    const next = { ...server, token: done.token, oauth: done.oauth };
    cacheAccessToken(connectionFor(next), done.token);
    set((s) => ({ servers: patch(s.servers, done.serverId, { token: done.token, oauth: done.oauth, status: 'new', error: undefined }) }));
    await get().refreshServer(done.serverId);
    return server.name;
  },
}), {
  name: 'atlas-mcp-servers',
  storage: createJSONStorage(() => AsyncStorage),
  // Never write tokens to plain app storage. Tokens live in secure storage and stay in memory only for this run.
  partialize: (s) => ({ servers: s.servers.map(({ token: _token, ...server }) => server) }),
  // Move tokens saved by older versions into secure storage, then keep them only in memory.
  merge: (persisted, current) => {
    const saved = (persisted as { servers?: Array<McpServer & { token?: string }> } | undefined)?.servers;
    if (!Array.isArray(saved)) return current;
    const servers = saved.map(({ token, ...server }) => {
      if (token) void saveIntegrationToken(server.id, token);
      return token ? { ...server, token } : server;
    });
    return { ...current, servers };
  },
}));
