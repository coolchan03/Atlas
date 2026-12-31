/* eslint-disable max-lines -- Client transport, capability lists, reconnect and result validation stay in one client. */
/**
 * A small MCP (Model Context Protocol) client. MCP is the open format other AI apps use to offer tools:
 * a server lists its tools and Atlantis calls them over JSON-RPC. Web (HTTP) servers work on every build; a local
 * command (stdio) server runs only in the Windows app (see stdio.ts). Each tool call still passes the approval gate.
 */
import type { McpStdioConfig } from './stdio';
import { stdioRpc } from './stdio';
import { refreshOAuthAccessToken, type McpOAuthInfo } from './oauth';
import { markHealthError, markHealthOk } from './health';

export { mcpHealthSnapshot, mcpServerHealth, mcpServerHealthLine, resetMcpHealth } from './health';
export type { McpAuthState, McpServerHealth, McpTransport } from './health';

export interface McpToolInfo {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export interface McpConnection {
  url: string;
  token?: string;
  /** Extra HTTP headers from an imported config (for servers that need an API key or a custom header). */
  headers?: Record<string, string>;
  /** Sign-in details for a server that uses OAuth; lets an expired access token be renewed. */
  oauth?: McpOAuthInfo;
  /** Saved server id, used to keep its renewed token in memory for this run. */
  serverId?: string;
  /** Set for a local server that runs as a program on the Windows computer instead of a web address. */
  stdio?: McpStdioConfig;
}

export interface McpResourceInfo {
  uri: string;
  name?: string;
  description?: string;
  mimeType?: string;
}

export interface McpPromptArg {
  name: string;
  description?: string;
  required?: boolean;
}

export interface McpPromptInfo {
  name: string;
  description?: string;
  arguments?: McpPromptArg[];
}

const REQUEST_TIMEOUT_MS = 25_000;
const MAX_BODY_CHARS = 256 * 1024;
const MAX_TOOLS = 200;
const PROTOCOL_VERSION = '2025-06-18';
let nextId = 0;

/** Per-server Streamable HTTP session id, the protocol version and the capabilities the server agreed to. */
interface SessionState { id?: string; version?: string; capabilities?: Record<string, unknown> }
const sessions = new Map<string, SessionState>();
const renewedTokens = new Map<string, string>();

/** A server address must be a full http(s) URL; anything else is a mistake the person should see at once. */
export function checkServerUrl(url: string): string {
  const clean = (url || '').trim();
  if (!/^https?:\/\/[^\s/]+/i.test(clean)) throw new Error('The server address must start with https:// or http://.');
  return clean;
}

const sessionKey = (connection: McpConnection): string => `${connection.url}|${connection.serverId || ''}|${connection.oauth?.clientId || ''}`;

function headersFor(connection: McpConnection, session: SessionState, key: string): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(connection.headers ?? {})) headers[name] = value;
  const has = (wanted: string) => Object.keys(headers).some((name) => name.toLowerCase() === wanted);
  if (!has('content-type')) headers['content-type'] = 'application/json';
  if (!has('accept')) headers.accept = 'application/json, text/event-stream';
  const token = renewedTokens.get(key) ?? connection.token;
  if (token) {
    for (const name of Object.keys(headers)) if (name.toLowerCase() === 'authorization') delete headers[name];
    headers.authorization = `Bearer ${token}`;
  }
  if (session.id) headers['mcp-session-id'] = session.id;
  if (session.version) headers['mcp-protocol-version'] = session.version;
  return headers;
}

interface DesktopReply { status: number; headers: Record<string, string>; body: string }
type DesktopRequest = (url: string, init: { method?: string; headers?: unknown; body?: unknown }) => Promise<DesktopReply>;

/** What the desktop process will send: secure addresses, and plain http to this computer only. */
const BRIDGED = /^(https:\/\/|http:\/\/(127\.0\.0\.1|localhost|\[::1\])(?=[:/?#]|$))/i;

/** In the Windows app the desktop process sends the request, so servers that refuse web pages still work. A server on the home network goes the window's own way. */
async function platformFetch(url: string, init: RequestInit): Promise<Response> {
  const desktop = (globalThis as { atlasHost?: { httpRequest?: DesktopRequest } }).atlasHost?.httpRequest;
  if (!desktop || !BRIDGED.test(url)) return fetch(url, init);
  const stopped = new Promise<never>((_resolve, reject) => {
    init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
  });
  const reply = await Promise.race([desktop(url, { method: init.method, headers: init.headers, body: init.body }), stopped]);
  const headers = new Map(Object.entries(reply.headers).map(([name, value]) => [name.toLowerCase(), value]));
  return { status: reply.status, ok: reply.status >= 200 && reply.status < 300, headers: { get: (name: string) => headers.get(name.toLowerCase()) ?? null }, text: async () => reply.body } as unknown as Response;
}

async function fetchWithTimeout(url: string, init: RequestInit, signal?: AbortSignal): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort);
  try {
    return await platformFetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    const err = error as Error;
    if (err?.name === 'AbortError') throw new Error(signal?.aborted ? 'The call was stopped.' : 'The server did not answer in time.');
    if (err instanceof TypeError) throw new Error('Could not reach the server. Check the address and your connection.');
    throw err;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

function rememberSession(res: Response, key: string, state: SessionState): void {
  const id = res.headers?.get?.('mcp-session-id');
  if (typeof id === 'string' && id) { state.id = id; sessions.set(key, state); }
}

/** Keeps a token renewed by the store in step with the in-memory token this client uses for retries. */
export function cacheAccessToken(connection: McpConnection, token: string): void {
  renewedTokens.set(sessionKey(connection), token);
}

async function renewToken(connection: McpConnection, key: string): Promise<void> {
  if (!connection.oauth) throw new Error('The server answered with status 401 and needs a new sign-in. Open MCP tool servers and sign in again.');
  try {
    const fresh = await refreshOAuthAccessToken(connection.oauth);
    renewedTokens.set(key, fresh.token);
    sessions.delete(key);
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    throw new Error(`The server answered with status 401 and the sign-in could not be renewed: ${why} Open MCP tool servers and sign in again.`);
  }
}

/** A plain, actionable message for a failed HTTP status. */
export function httpStatusError(status: number): string {
  if (status === 401) return 'The server answered with status 401: the sign-in is missing or expired. Open MCP tool servers and sign in again.';
  if (status === 403) return 'The server answered with status 403: this sign-in does not have the permission the action needs. Check the token scopes or reconnect.';
  if (status === 404) return 'The server answered with status 404: check the server address, or sign in again if the server moved.';
  if (status === 429) return 'The server answered with status 429: it is limiting how often Atlantis may call. Wait a moment and try again.';
  if (status >= 500) return `The server answered with status ${status}: the server had an internal error. Try again later and check the server health.`;
  return `The server answered with status ${status}. Check the address and the token.`;
}

/** JSON-RPC result from a reply that may be plain JSON or a stream of server-sent events. */
function readReply(text: string, contentType: string, id: number): any {
  const body = text.slice(0, MAX_BODY_CHARS);
  if (contentType.includes('text/event-stream')) {
    for (const block of body.split(/\r?\n\r?\n/)) {
      const data = block.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('\n');
      if (!data) continue;
      try {
        const msg = JSON.parse(data);
        // Match the reply to this request only: a server-sent notification has no id and must not be read as the answer.
        if (msg && msg.id === id) return msg;
      } catch { /* keep looking at the next event */ }
    }
    throw new Error('The server sent a stream Atlantis could not read.');
  }
  try { return JSON.parse(body); } catch { throw new Error('The server sent a reply that is not JSON.'); }
}

async function sendStdio(stdio: McpStdioConfig, payload: Record<string, unknown>): Promise<any> {
  const reply = await stdioRpc(stdio, payload);
  if (payload.id === undefined) return undefined; // a notification: no reply is expected
  if (reply?.error) throw new Error(String(reply.error?.message || reply.error || 'The local server returned an error.'));
  return reply?.result;
}

function readHttpReply(res: Response, payload: Record<string, unknown>, key: string): any {
  if (payload.id === undefined) return undefined; // a notification: no reply is expected
  if (!res.ok) throw new Error(httpStatusError(res.status));
  return res.text().then((text) => {
    if (!text.trim()) throw new Error('The server sent an empty reply.');
    const contentType = res.headers?.get?.('content-type') || '';
    const parsed = readReply(text, contentType, Number(payload.id));
    if (parsed?.error) throw new Error(String(parsed.error?.message || 'The server returned an error.'));
    if (payload.method === 'initialize') {
      const state = sessions.get(key) ?? {};
      if (typeof parsed?.result?.protocolVersion === 'string') state.version = parsed.result.protocolVersion;
      if (parsed?.result?.capabilities && typeof parsed.result.capabilities === 'object') state.capabilities = parsed.result.capabilities as Record<string, unknown>;
      sessions.set(key, state);
    }
    return parsed?.result;
  });
}

async function sendHttp(connection: McpConnection, payload: Record<string, unknown>, signal?: AbortSignal): Promise<any> {
  const url = checkServerUrl(connection.url);
  const key = sessionKey(connection);
  const method = String(payload.method || '');
  let sessionRetried = false;
  let authRetried = false;
  for (let attempt = 0; attempt < 3; attempt++) {
    const session = sessions.get(key) ?? {};
    if (signal?.aborted) throw new Error('The call was stopped.');
    const res = await fetchWithTimeout(url, { method: 'POST', headers: headersFor(connection, session, key), body: JSON.stringify(payload) }, signal);
    rememberSession(res, key, session);
    const missingSession = (res.status === 400 || res.status === 404) && !session.id && method !== 'initialize';
    if ((res.status === 404 && session.id || missingSession) && method !== 'initialize' && !sessionRetried) {
      // A Streamable HTTP server has no session for this call (app restart, timeout or server restart):
      // open a new one. A write is never sent twice: only read calls are replayed after reconnect.
      sessionRetried = true;
      sessions.delete(key);
      await initializeServer(connection, signal);
      if (method === 'tools/call') {
        throw new Error('The server session ended before this action ran. Atlantis reconnected. Check the server result, then try again.');
      }
      continue;
    }
    if (res.status === 401 && connection.oauth && !authRetried) {
      authRetried = true;
      await renewToken(connection, key);
      continue;
    }
    return readHttpReply(res, payload, key);
  }
  throw new Error('The server kept asking for a new session. Check it again in MCP tool servers.');
}

async function send(connection: McpConnection, payload: Record<string, unknown>, signal?: AbortSignal): Promise<any> {
  if (signal?.aborted) throw new Error('The call was stopped.');
  try {
    const result = connection.stdio ? await sendStdio(connection.stdio, payload) : await sendHttp(connection, payload, signal);
    markHealthOk(connection);
    return result;
  } catch (error) {
    markHealthError(connection, error);
    throw error;
  }
}

/** Opens a session with a server: the first call any MCP server expects. */
export async function initializeServer(connection: McpConnection, signal?: AbortSignal): Promise<string> {
  const result = await send(connection, {
    jsonrpc: '2.0', id: ++nextId, method: 'initialize',
    params: { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: 'Atlantis', version: '1.0' } },
  }, signal);
  await send(connection, { jsonrpc: '2.0', method: 'notifications/initialized' }, signal).catch(() => undefined);
  return String(result?.serverInfo?.name || 'MCP server');
}

/** Every tool a server offers, across pages, up to MAX_TOOLS. */
export async function listServerTools(connection: McpConnection, signal?: AbortSignal): Promise<McpToolInfo[]> {
  const tools: McpToolInfo[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 10 && tools.length < MAX_TOOLS; page++) {
    const result = await send(connection, { jsonrpc: '2.0', id: ++nextId, method: 'tools/list', params: cursor ? { cursor } : {} }, signal);
    const batch = Array.isArray(result?.tools) ? result.tools : [];
    for (const raw of batch) {
      if (!raw || typeof raw.name !== 'string' || !raw.name.trim()) continue;
      tools.push({
        name: raw.name.trim(),
        description: typeof raw.description === 'string' ? raw.description : undefined,
        inputSchema: raw.inputSchema && typeof raw.inputSchema === 'object' ? raw.inputSchema : undefined,
      });
      if (tools.length >= MAX_TOOLS) break;
    }
    cursor = typeof result?.nextCursor === 'string' && result.nextCursor ? result.nextCursor : undefined;
    if (!cursor) break;
  }
  return tools;
}

/** Checks the shape of a tool reply before it is read. Returns a plain problem, or null when it is usable. */
export function validateToolResult(result: unknown): string | null {
  if (!result || typeof result !== 'object' || Array.isArray(result)) return 'The server sent a tool result with the wrong shape.';
  const content = (result as { content?: unknown }).content;
  if (content !== undefined && !Array.isArray(content)) return 'The server sent a tool result that is not a content list.';
  return null;
}

/** Runs one tool on a server and returns its text output. An error from the server becomes a thrown error. */
export async function callServerTool(connection: McpConnection, call: { name: string; arguments: Record<string, unknown>; signal?: AbortSignal }): Promise<string> {
  if (call.signal?.aborted) throw new Error('The call was stopped.');
  const result = await send(connection, { jsonrpc: '2.0', id: ++nextId, method: 'tools/call', params: { name: call.name, arguments: call.arguments ?? {} } }, call.signal);
  if (call.signal?.aborted) throw new Error('The call was stopped.');
  const problem = validateToolResult(result);
  if (problem) throw new Error(problem);
  const parts: string[] = Array.isArray(result?.content) ? result.content : [];
  const text = parts.map((p: any) => {
    if (p?.type === 'text' && typeof p.text === 'string') return p.text;
    if (p?.type === 'resource' && typeof p.resource?.text === 'string') return p.resource.text;
    return p?.type ? `[${p.type}]` : '';
  }).filter(Boolean).join('\n').slice(0, 60_000);
  if (result?.isError) throw new Error(text || 'The server reported that the tool failed.');
  return text || 'The tool finished and returned no text.';
}

/** What one MCP server in a pasted config file offers: a web address, or (in the Windows app) a local command. */
export interface McpConfigEntry { name: string; url?: string; token?: string; headers?: Record<string, string>; command?: string; args?: string[]; env?: Record<string, string> }

export interface ParsedMcpConfig { servers: McpConfigEntry[]; skipped: string[] }

const isServerEntry = (v: any) => !!v && typeof v === 'object' && ('url' in v || 'command' in v || 'type' in v);

/** The server map inside a pasted config: under mcpServers, under servers, or the whole object when it is one. */
function configSource(raw: any): any {
  if (raw?.mcpServers && typeof raw.mcpServers === 'object') return raw.mcpServers;
  if (raw?.servers && typeof raw.servers === 'object') return raw.servers;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const values = Object.values(raw);
    if (values.length && values.every(isServerEntry)) return raw;
  }
  throw new Error('No MCP servers found. Expected a list under "mcpServers".');
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

function stringMap(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) if (typeof v === 'string') out[k] = v;
  return Object.keys(out).length ? out : undefined;
}

/** A local command entry, or null when the entry has no command or local servers are not allowed here. */
function localEntry(name: string, entry: any, allowLocal: boolean): McpConfigEntry | null {
  const command = typeof entry?.command === 'string' ? entry.command.trim() : '';
  if (!allowLocal || !name || !command) return null;
  return { name, command, args: stringList(entry?.args), env: stringMap(entry?.env) };
}

/** One config entry as a connection, or null when it has no web address and no usable local command. */
function entryToServer(name: string, entry: any, allowLocal: boolean): McpConfigEntry | null {
  const url = typeof entry?.url === 'string' ? entry.url.trim() : '';
  if (name && /^https?:\/\//i.test(url)) {
    const headers = stringMap(entry?.headers);
    const authName = headers ? Object.keys(headers).find((k) => k.toLowerCase() === 'authorization') : undefined;
    const auth = authName ? headers?.[authName] : undefined;
    const bearer = typeof auth === 'string' && /^Bearer\s+/i.test(auth) ? auth.replace(/^Bearer\s+/i, '') : undefined;
    const token = typeof entry?.token === 'string' && entry.token ? entry.token : bearer;
    // A Bearer token is saved on its own; other headers stay as custom headers. A non-Bearer Authorization stays too.
    if (headers && authName && bearer) delete headers[authName];
    const extra = headers && Object.keys(headers).length ? { headers } : {};
    return { name, url, token, ...extra };
  }
  return localEntry(name, entry, allowLocal);
}

/** Reads a Claude/OpenClaw style MCP config: {"mcpServers":{"name":{"url":"https://...","headers":{...}}}} or {"servers":[...]}. */
export function parseMcpConfig(text: string, options: { allowLocal?: boolean } = {}): ParsedMcpConfig {
  let raw: any;
  try { raw = JSON.parse(text); } catch { throw new Error('That text is not valid JSON. Paste the config file contents, with its braces and quotes.'); }
  const source = configSource(raw);
  const entries: Array<[string, any]> = Array.isArray(source) ? source.map((s: any) => [String(s?.name ?? ''), s]) : Object.entries(source);
  const servers: McpConfigEntry[] = [];
  const skipped: string[] = [];
  for (const [key, entry] of entries) {
    const name = String(entry?.name || key || '').trim();
    const server = entryToServer(name, entry, !!options.allowLocal);
    if (server) servers.push(server); else skipped.push(name || 'unnamed server');
  }
  return { servers: servers.slice(0, 50), skipped };
}

const cleanName = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'tool';

/** The name prefix shared by every tool of one server, so approvals for that server can be found and removed. */
export function mcpServerToolPrefix(serverName: string): string {
  return `mcp__${cleanName(serverName).slice(0, 20)}__`;
}

/** A model-safe tool name for a server tool: lower case letters, digits and underscores, at most 64 characters. */
export function mcpModelToolName(serverName: string, toolName: string): string {
  return `${mcpServerToolPrefix(serverName)}${cleanName(toolName).slice(0, 30)}`.slice(0, 64).replace(/_+$/, '');
}

function typeMatches(value: unknown, type: unknown): boolean {
  if (typeof type !== 'string') return true;
  if (type === 'string') return typeof value === 'string';
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value);
  if (type === 'integer') return typeof value === 'number' && Number.isInteger(value);
  if (type === 'boolean') return typeof value === 'boolean';
  if (type === 'array') return Array.isArray(value);
  if (type === 'object') return !!value && typeof value === 'object' && !Array.isArray(value);
  if (type === 'null') return value === null;
  return true;
}

function checkShape(value: unknown, schema: any, path: string): string | null {
  const types = Array.isArray(schema.type) ? schema.type : schema.type ? [schema.type] : [];
  if (types.length && !types.some((t: unknown) => typeMatches(value, t))) return `${path} has the wrong type`;
  if (Array.isArray(schema.enum) && schema.enum.length && !schema.enum.includes(value)) return `${path} must be one of: ${schema.enum.join(', ')}`;
  return null;
}

function checkArray(value: unknown, schema: any, path: string): string | null {
  if (!Array.isArray(value) || !schema.items) return null;
  for (let i = 0; i < value.length; i++) {
    const problem = checkValue(value[i], schema.items, `${path}[${i}]`);
    if (problem) return problem;
  }
  return null;
}

function checkObject(value: unknown, schema: any): string | null {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !schema.properties || typeof schema.properties !== 'object') return null;
  const obj = value as Record<string, unknown>;
  const required = Array.isArray(schema.required) ? schema.required : [];
  for (const key of required) {
    if (typeof key === 'string' && (obj[key] === undefined || obj[key] === null)) return `${key} is required`;
  }
  for (const [key, sub] of Object.entries(schema.properties as Record<string, unknown>)) {
    if (obj[key] === undefined) continue;
    const problem = checkValue(obj[key], sub, key);
    if (problem) return problem;
  }
  return null;
}

function checkValue(value: unknown, schema: any, path: string): string | null {
  if (!schema || typeof schema !== 'object') return null;
  return checkShape(value, schema, path) ?? checkArray(value, schema, path) ?? checkObject(value, schema);
}

/** Checks call arguments against a tool's JSON schema. Returns a plain problem text, or null when they fit. */
export function validateToolArguments(inputSchema: Record<string, unknown> | undefined, args: unknown): string | null {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return 'The arguments must be an object.';
  if (!inputSchema || typeof inputSchema !== 'object') return null;
  return checkValue(args, inputSchema, 'arguments');
}

function parseResources(result: any): McpResourceInfo[] {
  const rows = Array.isArray(result?.resources) ? result.resources : [];
  const out: McpResourceInfo[] = [];
  for (const raw of rows) {
    if (!raw || typeof raw.uri !== 'string' || !raw.uri.trim()) continue;
    out.push({
      uri: raw.uri.trim(),
      name: typeof raw.name === 'string' ? raw.name : undefined,
      description: typeof raw.description === 'string' ? raw.description : undefined,
      mimeType: typeof raw.mimeType === 'string' ? raw.mimeType : undefined,
    });
    if (out.length >= 100) break;
  }
  return out;
}

function sessionSupports(connection: McpConnection, capability: string): boolean {
  if (connection.stdio) return true;
  const caps = sessions.get(sessionKey(connection))?.capabilities;
  return !caps || !!caps[capability];
}

/** The resources (files, notes, records) a server offers, across pages. A server without resources is normal, so this returns []. */
export async function listServerResources(connection: McpConnection, signal?: AbortSignal): Promise<McpResourceInfo[]> {
  if (!sessionSupports(connection, 'resources')) return [];
  const out: McpResourceInfo[] = [];
  let cursor: string | undefined;
  try {
    for (let page = 0; page < 10 && out.length < 100; page++) {
      const result = await send(connection, { jsonrpc: '2.0', id: ++nextId, method: 'resources/list', params: cursor ? { cursor } : {} }, signal);
      out.push(...parseResources(result));
      cursor = typeof result?.nextCursor === 'string' && result.nextCursor ? result.nextCursor : undefined;
      if (!cursor) break;
    }
    return out.slice(0, 100);
  } catch { return out; }
}

/** Reads one resource by its address and returns its text. */
export async function readServerResource(connection: McpConnection, uri: string, signal?: AbortSignal): Promise<string> {
  const result = await send(connection, { jsonrpc: '2.0', id: ++nextId, method: 'resources/read', params: { uri } }, signal);
  const parts: string[] = Array.isArray(result?.contents) ? result.contents : [];
  const text = parts.map((c: any) => {
    if (typeof c?.text === 'string') return c.text;
    if (typeof c?.blob === 'string') return `[binary ${c.mimeType || 'data'}, ${c.blob.length} characters]`;
    return '';
  }).filter(Boolean).join('\n').slice(0, 60_000);
  return text || 'The resource is empty.';
}

function parsePrompts(result: any): McpPromptInfo[] {
  const rows = Array.isArray(result?.prompts) ? result.prompts : [];
  const out: McpPromptInfo[] = [];
  for (const raw of rows) {
    if (!raw || typeof raw.name !== 'string' || !raw.name.trim()) continue;
    const args = Array.isArray(raw.arguments) ? raw.arguments : [];
    out.push({
      name: raw.name.trim(),
      description: typeof raw.description === 'string' ? raw.description : undefined,
      arguments: args.filter((a: any) => a && typeof a.name === 'string').map((a: any) => ({
        name: a.name, description: typeof a.description === 'string' ? a.description : undefined, required: !!a.required,
      })),
    });
    if (out.length >= 100) break;
  }
  return out;
}

/** The ready-made prompts a server offers, across pages. A server without prompts is normal, so this returns []. */
export async function listServerPrompts(connection: McpConnection, signal?: AbortSignal): Promise<McpPromptInfo[]> {
  if (!sessionSupports(connection, 'prompts')) return [];
  const out: McpPromptInfo[] = [];
  let cursor: string | undefined;
  try {
    for (let page = 0; page < 10 && out.length < 100; page++) {
      const result = await send(connection, { jsonrpc: '2.0', id: ++nextId, method: 'prompts/list', params: cursor ? { cursor } : {} }, signal);
      out.push(...parsePrompts(result));
      cursor = typeof result?.nextCursor === 'string' && result.nextCursor ? result.nextCursor : undefined;
      if (!cursor) break;
    }
    return out.slice(0, 100);
  } catch { return out; }
}

/** Runs one of the server's prompts with the given arguments and returns the text it gives back. */
export async function getServerPrompt(connection: McpConnection, call: { name: string; arguments?: Record<string, unknown>; signal?: AbortSignal }): Promise<string> {
  const result = await send(connection, { jsonrpc: '2.0', id: ++nextId, method: 'prompts/get', params: { name: call.name, arguments: call.arguments ?? {} } }, call.signal);
  const messages: any[] = Array.isArray(result?.messages) ? result.messages : [];
  const text = messages.map((m: any) => {
    const c = m?.content;
    if (typeof c?.text === 'string') return c.text;
    if (typeof c === 'string') return c;
    return '';
  }).filter(Boolean).join('\n\n').slice(0, 60_000);
  if (typeof result?.description === 'string' && !text) return result.description;
  return text || 'The prompt returned no text.';
}

/** The schema the model receives: always an object schema, even when the server sent none. */
export function modelSchema(inputSchema?: Record<string, unknown>): Record<string, unknown> {
  const s = inputSchema && typeof inputSchema === 'object' ? inputSchema : {};
  const props = s.properties && typeof s.properties === 'object' ? s.properties : {};
  const required = Array.isArray(s.required) ? s.required.filter((r): r is string => typeof r === 'string') : [];
  return { type: 'object', properties: props, ...(required.length ? { required } : {}) };
}
