/** MCP server protocol handler exposing selected Atlas tools. Mount it on a transport host; no network server here. */
import { EMPTY_ADMIN_POLICY, evaluatePolicy } from '../../admin/policy';
import type { AdminPolicy } from '../../admin/types';

export interface JsonRpcSuccessResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result: unknown;
}

export interface JsonRpcErrorResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  error: { code: number; message: string; data?: unknown };
}

export type JsonRpcResponse = JsonRpcSuccessResponse | JsonRpcErrorResponse;

export interface McpExposedTool {
  name: string;
  description?: string;
  inputSchema: Record<string, unknown>;
}

export interface McpServerInfo {
  name: string;
  version: string;
}

export interface McpToolInvokerContext {
  signal?: AbortSignal;
}

export type McpToolInvoker = (name: string, args: Record<string, unknown>, context: McpToolInvokerContext) => Promise<unknown> | unknown;

export interface McpServerHandlerOptions {
  serverInfo: McpServerInfo;
  /** Only these tools are exposed. Unlisted tools are refused even if they exist in the app. */
  tools: readonly McpExposedTool[];
  invokeTool: McpToolInvoker;
  protocolVersions?: readonly string[];
  /** Per-call timeout in milliseconds. Defaults to 30000. */
  timeoutMs?: number;
  /** Admin policy for exposed tool calls. */
  policy?: AdminPolicy;
  getPolicy?: () => AdminPolicy | null | undefined;
}

export interface McpCallToolResult {
  content: Array<{ type: 'text'; text: string }>;
  isError: boolean;
}

const DEFAULT_PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26'] as const;
const TOOL_NAME = /^[A-Za-z0-9_.-]{1,64}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function safeError(error: unknown): string {
  const message = String(error instanceof Error ? error.message : error ?? 'The tool call failed.');
  return message
    .replace(/\b(bearer|token|api[_-]?key|authorization|password|pin|secret)\b\s*[:=]?\s*\S+/gi, '$1 [redacted]')
    .replace(/\b(sk|hf|ghp|gho|xox[abp])[-_][A-Za-z0-9_-]{8,}\b/g, '[redacted]')
    .slice(0, 1000);
}

function errorResponse(id: string | number | null, code: number, message: string): JsonRpcErrorResponse {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

interface ParsedRpcRequest {
  ok: true;
  request: Record<string, unknown>;
  id: string | number | null;
  hasId: boolean;
}

function normalizeTools(raw: readonly McpExposedTool[]): McpExposedTool[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new Error('Expose at least one tool.');
  const names = new Set<string>();
  const tools: McpExposedTool[] = [];
  for (const candidate of raw) {
    const tool = candidate as Partial<McpExposedTool> | null;
    if (!tool || typeof tool.name !== 'string' || !TOOL_NAME.test(tool.name)) throw new Error('Each exposed MCP tool needs a valid name.');
    if (names.has(tool.name)) throw new Error(`Exposed MCP tool repeats: ${tool.name}`);
    if (!isRecord(tool.inputSchema)) throw new Error(`MCP tool ${tool.name} needs an inputSchema object.`);
    names.add(tool.name);
    tools.push({
      name: tool.name,
      ...(typeof tool.description === 'string' && tool.description ? { description: tool.description.slice(0, 400) } : {}),
      inputSchema: JSON.parse(JSON.stringify(tool.inputSchema)) as Record<string, unknown>,
    });
  }
  return tools;
}

function parseRpcRequest(raw: unknown): ParsedRpcRequest | { ok: false; response: JsonRpcErrorResponse } {
  let request: unknown = raw;
  if (typeof raw === 'string') {
    try { request = JSON.parse(raw); } catch { return { ok: false, response: errorResponse(null, -32700, 'Parse error: the message is not valid JSON.') }; }
  }
  if (!isRecord(request) || request.jsonrpc !== '2.0' || typeof request.method !== 'string') {
    return { ok: false, response: errorResponse(null, -32600, 'Invalid JSON-RPC request.') };
  }
  const hasId = Object.prototype.hasOwnProperty.call(request, 'id');
  const rawId = request.id;
  if (hasId && rawId !== null && typeof rawId !== 'string' && typeof rawId !== 'number') return { ok: false, response: errorResponse(null, -32600, 'Invalid JSON-RPC id.') };
  return { ok: true, request, hasId, id: hasId ? rawId as string | number | null : null };
}

/** Pick an explicit allowlist of tools for exposure. Unknown names are an error, never silently ignored. */
export function selectExposedTools(catalog: readonly McpExposedTool[], names: readonly string[]): McpExposedTool[] {
  if (!Array.isArray(names) || names.length === 0) throw new Error('Select at least one tool to expose.');
  const unique = Array.from(new Set(names.map((name) => name.trim())));
  const selected: McpExposedTool[] = [];
  for (const name of unique) {
    const tool = catalog.find((entry) => entry.name === name);
    if (!tool) throw new Error(`Tool not found in Atlas tool catalog: ${name}`);
    selected.push({
      name: tool.name,
      ...(tool.description ? { description: tool.description } : {}),
      inputSchema: JSON.parse(JSON.stringify(tool.inputSchema)) as Record<string, unknown>,
    });
  }
  return selected;
}

function resultText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === undefined) return '';
  try { return JSON.stringify(value) ?? ''; } catch { return String(value); }
}

/** MCP JSON-RPC handler for initialize, tools/list, tools/call and ping. */
export class McpServerHandler {
  private readonly serverInfo: McpServerInfo;
  private readonly tools: McpExposedTool[];
  private readonly invokeTool: McpToolInvoker;
  private readonly protocolVersions: string[];
  private readonly timeoutMs: number;
  private readonly policy: AdminPolicy;
  private readonly getPolicy?: () => AdminPolicy | null | undefined;

  constructor(options: McpServerHandlerOptions) {
    const info = options?.serverInfo as Partial<McpServerInfo> | undefined;
    if (!options || !info || typeof info.name !== 'string' || !info.name.trim() || typeof info.version !== 'string' || !info.version.trim()) throw new Error('MCP serverInfo needs a name and version.');
    if (typeof options.invokeTool !== 'function') throw new Error('An MCP tool invoker is required.');
    const tools = normalizeTools(options.tools);
    this.serverInfo = { name: info.name.trim().slice(0, 80), version: info.version.trim().slice(0, 40) };
    this.tools = tools;
    this.invokeTool = options.invokeTool;
    const versions = Array.isArray(options.protocolVersions) && options.protocolVersions.length
      ? options.protocolVersions.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      : [...DEFAULT_PROTOCOL_VERSIONS];
    this.protocolVersions = versions.length ? versions : [...DEFAULT_PROTOCOL_VERSIONS];
    this.timeoutMs = Math.max(10, Math.min(300_000, Math.floor(options.timeoutMs ?? 30_000)));
    this.policy = options.policy ?? EMPTY_ADMIN_POLICY;
    this.getPolicy = options.getPolicy;
  }

  listExposedTools(): McpExposedTool[] {
    return JSON.parse(JSON.stringify(this.tools)) as McpExposedTool[];
  }

  private toolResult(text: string, isError: boolean): McpCallToolResult {
    return { content: [{ type: 'text', text }], isError };
  }

  private async invokeWithGuard(name: string, args: Record<string, unknown>, externalSignal?: AbortSignal): Promise<unknown> {
    const controller = new AbortController();
    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) controller.abort();
      else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let rejectAborted: ((error: Error) => void) | undefined;
    const aborted = new Promise<never>((_resolve, reject) => { rejectAborted = reject; });
    const onAbort = () => rejectAborted?.(new Error('stopped'));
    if (!controller.signal.aborted) controller.signal.addEventListener('abort', onAbort, { once: true });
    if (!controller.signal.aborted) {
      timer = setTimeout(() => { timedOut = true; controller.abort(); }, this.timeoutMs);
    }
    try {
      if (controller.signal.aborted) throw new Error('aborted');
      return await Promise.race([
        Promise.resolve().then(() => this.invokeTool(name, args, { signal: controller.signal })),
        aborted,
      ]);
    } catch (error) {
      if (timedOut) throw new Error('The tool call timed out.');
      if (controller.signal.aborted) throw new Error('The tool call was stopped.');
      throw error;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      controller.signal.removeEventListener('abort', onAbort);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }
  }

  private async callTool(id: string | number | null, params: unknown, signal?: AbortSignal): Promise<JsonRpcResponse> {
    if (!isRecord(params) || typeof params.name !== 'string' || !params.name.trim()) return errorResponse(id, -32602, 'tools/call needs a tool name.');
    const args = params.arguments;
    if (args !== undefined && !isRecord(args)) return errorResponse(id, -32602, 'tools/call arguments must be an object.');
    const name = params.name.trim();
    if (!this.tools.some((tool) => tool.name === name)) {
      return { jsonrpc: '2.0', id, result: this.toolResult(`Tool is not exposed by this server: ${name.slice(0, 64)}`, true) };
    }
    const policy = this.getPolicy ? this.getPolicy() : this.policy;
    if (policy) {
      const decision = evaluatePolicy(policy, { kind: 'tool', id: name });
      if (!decision.allowed) return { jsonrpc: '2.0', id, result: this.toolResult(decision.reason, true) };
    }
    if (signal?.aborted) return { jsonrpc: '2.0', id, result: this.toolResult('The tool call was stopped.', true) };
    try {
      const value = await this.invokeWithGuard(name, args ? args as Record<string, unknown> : {}, signal);
      return { jsonrpc: '2.0', id, result: this.toolResult(resultText(value), false) };
    } catch (error) {
      return { jsonrpc: '2.0', id, result: this.toolResult(safeError(error), true) };
    }
  }

  private initialize(id: string | number | null, params: unknown): JsonRpcResponse {
    if (params !== undefined && !isRecord(params)) return errorResponse(id, -32602, 'initialize params must be an object.');
    const requested = isRecord(params) && typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
    const protocolVersion = this.protocolVersions.includes(requested) ? requested : this.protocolVersions[0];
    return {
      jsonrpc: '2.0', id,
      result: { protocolVersion, capabilities: { tools: { listChanged: false } }, serverInfo: this.serverInfo },
    };
  }

  /** Handles one JSON-RPC message. Returns null for notifications (no response is allowed). */
  async handle(raw: unknown, options: { signal?: AbortSignal } = {}): Promise<JsonRpcResponse | null> {
    const parsed = parseRpcRequest(raw);
    if (!parsed.ok) return parsed.response;
    const { request, id, hasId } = parsed;
    const method = request.method as string;
    if (!hasId || method.startsWith('notifications/')) return null;
    if (method === 'initialize') return this.initialize(id, request.params);
    if (method === 'ping') return { jsonrpc: '2.0', id, result: {} };
    if (method === 'tools/list') return { jsonrpc: '2.0', id, result: { tools: this.listExposedTools() } };
    if (method === 'tools/call') return this.callTool(id, request.params, options.signal);
    return errorResponse(id, -32601, `Method not found: ${method.slice(0, 80)}`);
  }
}
