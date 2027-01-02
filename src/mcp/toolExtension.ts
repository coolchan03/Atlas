/* eslint-disable max-params -- Stable tool names pass the base name, owner, server and used-name map together. */
/**
 * MCP servers as a tool extension for the chat tool loop. Each enabled server's tools, resources and prompts are offered
 * to the model with a safe name (mcp__server__name); a call goes through the transport, and the app's approval gate asks
 * the person before any MCP call runs (unknown tool names are treated as write actions). Duplicate names get a stable
 * server suffix, and a server limited to one project is offered only there.
 */
import { registerToolExtension, type ToolExtension, type ToolExtensionContext } from '../services/tools/extensions';
import type { ToolCall, ToolResult } from '../services/tools/types';
import { isSessionOnlyChat } from '../services/tools/chatPrivacy';
import { offGridOn } from '../atlasTools/offGridState';
import { connectionFor, useMcpStore, type McpServer } from '../stores/mcpStore';
import { callServerToolOnce, McpRecoveryError } from './callLedger';
import {
  callServerTool, getServerPrompt, mcpModelToolName, modelSchema, readServerResource, validateToolArguments,
  type McpPromptInfo, type McpResourceInfo, type McpToolInfo,
} from './client';

const CALL_TAG = /<mcp_tool_call>([\s\S]*?)<\/mcp_tool_call>/g;
const MAX_HINT_TOOLS = 40;

type ResolvedTool =
  | { modelName: string; server: McpServer; kind: 'tool'; tool: McpToolInfo }
  | { modelName: string; server: McpServer; kind: 'resource'; resource: McpResourceInfo }
  | { modelName: string; server: McpServer; kind: 'prompt'; prompt: McpPromptInfo };

function descriptionOf(entry: ResolvedTool): string {
  if (entry.kind === 'tool') return entry.tool.description || `${entry.tool.name} on ${entry.server.name}`;
  if (entry.kind === 'resource') return entry.resource.description || `Read the resource ${entry.resource.name || entry.resource.uri} on ${entry.server.name}`;
  return entry.prompt.description || `Use the prompt ${entry.prompt.name} on ${entry.server.name}`;
}

function schemaOf(entry: ResolvedTool): Record<string, unknown> {
  if (entry.kind === 'tool') return modelSchema(entry.tool.inputSchema);
  if (entry.kind === 'resource') return { type: 'object', properties: {} };
  const props: Record<string, unknown> = {};
  const required: string[] = [];
  for (const arg of entry.prompt.arguments ?? []) {
    props[arg.name] = { type: 'string', ...(arg.description ? { description: arg.description } : {}) };
    if (arg.required) required.push(arg.name);
  }
  return { type: 'object', properties: props, ...(required.length ? { required } : {}) };
}

const safeSuffix = (value: string): string => value.toLowerCase().replace(/[^a-z0-9]/g, '').slice(-6) || 'server';

function uniqueModelName(base: string, owner: string, server: McpServer, used: Map<string, string>): string {
  const existing = used.get(base);
  if (!existing) { used.set(base, owner); return base; }
  if (existing === owner) return base;
  let candidate = `${base.slice(0, 56)}_${safeSuffix(server.id)}`.slice(0, 64).replace(/_+$/, '');
  let n = 2;
  while (used.has(candidate) && used.get(candidate) !== owner) {
    const tag = `${safeSuffix(server.id)}${n}`;
    candidate = `${base.slice(0, 64 - tag.length - 1)}_${tag}`.replace(/_+$/, '');
    n += 1;
  }
  used.set(candidate, owner);
  return candidate;
}

/**
 * The enabled servers' tools, resources and prompts under model-safe names. A server limited to one project is
 * left out when another project (or no project) is open. A name clash gets a stable server suffix, so both
 * identically named tools stay reachable.
 */
export function resolveMcpTools(servers: McpServer[] = useMcpStore.getState().servers, projectId?: string | null, includeAllProjects = false): ResolvedTool[] {
  const out: ResolvedTool[] = [];
  const used = new Map<string, string>();
  const add = (
    base: string, owner: string, server: McpServer,
    entry: { kind: 'tool'; tool: McpToolInfo } | { kind: 'resource'; resource: McpResourceInfo } | { kind: 'prompt'; prompt: McpPromptInfo },
  ) => {
    const modelName = uniqueModelName(base, owner, server, used);
    out.push({ ...entry, server, modelName } as ResolvedTool);
  };
  for (const server of servers) {
    if (!server.enabled) continue;
    if (!includeAllProjects && server.projectId && server.projectId !== projectId) continue;
    // Off-grid mode: internet tool servers are off; local command servers need no network and stay.
    if (!server.command && offGridOn()) continue;
    const disabled = new Set(server.disabledTools ?? []);
    for (const tool of server.tools) {
      if (disabled.has(tool.name)) continue;
      add(mcpModelToolName(server.name, tool.name), `tool:${server.id}:${tool.name}`, server, { kind: 'tool', tool });
    }
    for (const resource of server.resources ?? []) {
      add(mcpModelToolName(server.name, `resource_${resource.name || resource.uri}`), `resource:${server.id}:${resource.uri}`, server, { kind: 'resource', resource });
    }
    for (const prompt of server.prompts ?? []) {
      add(mcpModelToolName(server.name, `prompt_${prompt.name}`), `prompt:${server.id}:${prompt.name}`, server, { kind: 'prompt', prompt });
    }
  }
  return out;
}

/** True for any MCP tool name (current, stale or made up), so private chats can refuse it. */
export function isMcpToolName(name: string): boolean {
  return name.startsWith('mcp__') || resolveMcpTools().some((t) => t.modelName === name);
}

/** True when the tool belongs to a server that requires an access token; such tools never get "Always allow". */
export function mcpToolUsesToken(name: string, projectId?: string | null): boolean {
  if (!isMcpToolName(name)) return false;
  const servers = useMcpStore.getState().servers;
  const direct = resolveMcpTools(servers, projectId).find((t) => t.modelName === name);
  if (direct) return !!direct.server.token;
  return !!resolveMcpTools(servers, projectId, true).find((t) => t.modelName === name)?.server.token;
}

function hintText(context?: ToolExtensionContext): string {
  const tools = resolveMcpTools(undefined, context?.projectId);
  if (!tools.length) return '';
  const list = tools.slice(0, MAX_HINT_TOOLS).map((t) => `- ${t.modelName}: ${descriptionOf(t).slice(0, 160)}`).join('\n');
  const more = tools.length > MAX_HINT_TOOLS ? `\n- and ${tools.length - MAX_HINT_TOOLS} more` : '';
  return `\n\nMCP tools from connected servers are available. Use one when the task needs it.\n${list}${more}\nIf you cannot call tools natively, write one call per block as <mcp_tool_call>{"name":"mcp__server__tool","arguments":{...}}</mcp_tool_call>.`;
}

function parseCalls(text: string): ToolCall[] {
  const calls: ToolCall[] = [];
  for (const m of text.matchAll(CALL_TAG)) {
    try {
      const raw = JSON.parse(m[1].trim());
      const name = String(raw?.name || raw?.tool || '').trim();
      if (!name) continue;
      const args = raw?.arguments && typeof raw.arguments === 'object' ? raw.arguments : {};
      calls.push({ id: `mcp-${calls.length}-${Date.now()}`, name, arguments: args });
    } catch { /* not a valid call: leave it out */ }
  }
  return calls;
}

function callKeyFor(call: ToolCall, toolName: string): string | null {
  if (!call.id && !call.context?.taskId) return null;
  return [call.context?.conversationId ?? 'chat', call.context?.taskId ?? '', call.id ?? '', toolName].join(':');
}

async function runResolved(found: ResolvedTool, args: Record<string, unknown>, call: ToolCall): Promise<string> {
  const connection = connectionFor(found.server);
  if (found.kind === 'resource') return readServerResource(connection, found.resource.uri, call.signal);
  if (found.kind === 'prompt') return getServerPrompt(connection, { name: found.prompt.name, arguments: args, signal: call.signal });
  const key = callKeyFor(call, found.tool.name);
  if (key) return callServerToolOnce(connection, { idempotencyKey: key, name: found.tool.name, arguments: args, signal: call.signal });
  return callServerTool(connection, { name: found.tool.name, arguments: args, signal: call.signal });
}

function stillAllowed(server: McpServer): void {
  const current = useMcpStore.getState().servers.find((item) => item.id === server.id);
  if (!current || !current.enabled || current.token !== server.token || current.command !== server.command) {
    throw new McpRecoveryError('Access to this MCP server was revoked while the action was running. Check the server result before you try again.');
  }
}

export const mcpToolExtension: ToolExtension = {
  id: 'mcp',
  getSystemPromptHint: (context) => hintText(context),
  getOpenAISchemas: (context) => resolveMcpTools(undefined, context?.projectId).map((entry) => ({
    type: 'function' as const,
    function: {
      name: entry.modelName,
      description: descriptionOf(entry).slice(0, 1024),
      parameters: schemaOf(entry),
    },
  })),
  parseToolCalls: (text) => parseCalls(text),
  stripFromVisibleText: (text) => text.replace(CALL_TAG, '').trim(),
  canHandle: (name, context) => resolveMcpTools(undefined, context?.projectId).some((t) => t.modelName === name),
  execute: async (call: ToolCall): Promise<ToolResult> => {
    const start = Date.now();
    if (isSessionOnlyChat(call.context?.conversationId)) {
      throw new Error('MCP tools send text to outside servers, so they cannot run in private or protected chats.');
    }
    const found = resolveMcpTools(undefined, call.context?.projectId).find((t) => t.modelName === call.name);
    if (!found && offGridOn()) throw new Error('Off-grid mode is on, so internet MCP servers are off. Turn off-grid mode off in Settings to use them.');
    if (!found) throw new Error('That MCP tool is not connected now. Check the server in Settings, then try again.');
    const args = call.arguments ?? {};
    const problem = validateToolArguments(schemaOf(found), args);
    if (problem) throw new Error(`The "${call.name}" tool was not run: ${problem}. Call it again with arguments that match its parameters.`);
    const text = await runResolved(found, args, call);
    stillAllowed(found.server);
    return { name: call.name, content: text, durationMs: Math.max(0, Date.now() - start) };
  },
  enabledToolCount: (context) => resolveMcpTools(undefined, context?.projectId).length,
};

/** Adds the MCP extension to the tool loop once (called at app start). */
export function registerMcpToolExtension(): void {
  registerToolExtension(mcpToolExtension);
}
