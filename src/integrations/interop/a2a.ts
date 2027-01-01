/** A2A 1.0-style agent card + JSON-RPC handler backed by an injectable task runner. */
import { EMPTY_ADMIN_POLICY, evaluatePolicy } from '../../admin/policy';
import type { AdminPolicy } from '../../admin/types';
import type { JsonRpcErrorResponse, JsonRpcResponse } from './mcpServer';

export type A2ATaskState = 'submitted' | 'working' | 'input-required' | 'completed' | 'canceled' | 'failed';
export type A2APart = { kind: 'text'; text: string } | { kind: 'data'; data: Record<string, unknown> };

export interface A2AMessage {
  kind?: 'message';
  role: 'user' | 'agent';
  parts: A2APart[];
  messageId?: string;
  taskId?: string;
  contextId?: string;
}

export interface A2ATask {
  kind: 'task';
  id: string;
  contextId: string;
  status: { state: A2ATaskState; timestamp: string; message?: A2AMessage };
  artifacts: Array<{ artifactId: string; name?: string; parts: A2APart[] }>;
  history?: A2AMessage[];
  metadata?: Record<string, unknown>;
}

export interface A2AAgentSkill {
  id: string;
  name: string;
  description: string;
  tags?: string[];
  examples?: string[];
  inputModes?: string[];
  outputModes?: string[];
}

export interface A2AAgentProvider {
  organization: string;
  url: string;
}

export interface A2AAgentCardInput {
  name: string;
  description: string;
  url: string;
  version: string;
  provider?: A2AAgentProvider;
  documentationUrl?: string;
  skills: A2AAgentSkill[];
  defaultInputModes?: string[];
  defaultOutputModes?: string[];
  capabilities?: Partial<{ streaming: boolean; pushNotifications: boolean; stateTransitionHistory: boolean }>;
}

export interface A2AAgentCard {
  name: string;
  description: string;
  url: string;
  version: string;
  protocolVersion: '1.0';
  preferredTransport: 'JSONRPC';
  provider?: A2AAgentProvider;
  documentationUrl?: string;
  capabilities: { streaming: boolean; pushNotifications: boolean; stateTransitionHistory: boolean };
  defaultInputModes: string[];
  defaultOutputModes: string[];
  skills: A2AAgentSkill[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function httpUrl(value: unknown, label: string): string {
  const url = text(value);
  if (!/^https?:\/\/[^\s]+$/i.test(url)) throw new Error(`${label} must start with https:// or http://.`);
  return url.replace(/\/+$/, '');
}

/** Validates and builds an agent card that can be served at `/.well-known/agent-card.json`. */
export function buildAgentCard(input: A2AAgentCardInput): A2AAgentCard {
  if (!isRecord(input)) throw new Error('Agent card input must be an object.');
  const name = text(input.name).slice(0, 100);
  const description = text(input.description).slice(0, 1000);
  const version = text(input.version).slice(0, 40);
  if (!name) throw new Error('Agent card name is required.');
  if (!description) throw new Error('Agent card description is required.');
  if (!version) throw new Error('Agent card version is required.');
  const url = httpUrl(input.url, 'Agent URL');
  if (!Array.isArray(input.skills) || input.skills.length === 0 || input.skills.length > 50) throw new Error('Agent card needs 1 to 50 skills.');
  const seen = new Set<string>();
  const skills: A2AAgentSkill[] = input.skills.map((raw, index) => {
    if (!isRecord(raw)) throw new Error(`Skill ${index + 1} must be an object.`);
    const id = text(raw.id).slice(0, 64);
    const skillName = text(raw.name).slice(0, 100);
    const skillDescription = text(raw.description).slice(0, 500);
    if (!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(id) || !skillName || !skillDescription) throw new Error(`Skill ${index + 1} needs a valid id, name and description.`);
    if (seen.has(id)) throw new Error(`Skill id repeats: ${id}`);
    seen.add(id);
    const tags = Array.isArray(raw.tags) ? raw.tags.map((tag) => text(tag)).filter(Boolean).slice(0, 12) : undefined;
    const examples = Array.isArray(raw.examples) ? raw.examples.map((item) => text(item)).filter(Boolean).slice(0, 10) : undefined;
    const inputModes = Array.isArray(raw.inputModes) ? raw.inputModes.map((item) => text(item)).filter(Boolean).slice(0, 10) : undefined;
    const outputModes = Array.isArray(raw.outputModes) ? raw.outputModes.map((item) => text(item)).filter(Boolean).slice(0, 10) : undefined;
    return { id, name: skillName, description: skillDescription, ...(tags?.length ? { tags } : {}), ...(examples?.length ? { examples } : {}), ...(inputModes?.length ? { inputModes } : {}), ...(outputModes?.length ? { outputModes } : {}) };
  });
  const modes = (value: unknown, fallback: string[]): string[] => {
    const list = Array.isArray(value) ? value.map((item) => text(item)).filter(Boolean).slice(0, 10) : [];
    return list.length ? list : fallback;
  };
  const provider = input.provider && isRecord(input.provider)
    ? { organization: text(input.provider.organization).slice(0, 100), url: httpUrl(input.provider.url, 'Provider URL') }
    : undefined;
  if (provider && !provider.organization) throw new Error('Provider organization is required.');
  const documentationUrl = input.documentationUrl === undefined ? undefined : httpUrl(input.documentationUrl, 'Documentation URL');
  return {
    name, description, url, version, protocolVersion: '1.0', preferredTransport: 'JSONRPC',
    ...(provider ? { provider } : {}), ...(documentationUrl ? { documentationUrl } : {}),
    capabilities: {
      streaming: input.capabilities?.streaming === true,
      pushNotifications: input.capabilities?.pushNotifications === true,
      stateTransitionHistory: input.capabilities?.stateTransitionHistory === true,
    },
    defaultInputModes: modes(input.defaultInputModes, ['text/plain']),
    defaultOutputModes: modes(input.defaultOutputModes, ['text/plain']),
    skills,
  };
}

export interface A2ATaskRunnerInput {
  taskId: string;
  contextId: string;
  message: A2AMessage;
  text: string;
  data: Array<Record<string, unknown>>;
  signal: AbortSignal;
}

export interface A2ATaskResult {
  text?: string;
  data?: Record<string, unknown>;
}

export type A2ATaskRunner = (input: A2ATaskRunnerInput) => Promise<A2ATaskResult | void> | A2ATaskResult | void;

export interface A2AHandlerOptions {
  taskRunner: A2ATaskRunner;
  now?: () => number;
  maxTasks?: number;
  generateId?: (prefix: 'task' | 'context' | 'message' | 'artifact') => string;
  /** Admin policy for the A2A tool entry. Blocking `a2a` refuses new tasks. */
  policy?: AdminPolicy;
  getPolicy?: () => AdminPolicy | null | undefined;
}

interface RunningTask {
  task: A2ATask;
  controller: AbortController;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function rpcError(id: string | number | null, code: number, message: string): JsonRpcErrorResponse {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

function safeError(error: unknown): string {
  return String(error instanceof Error ? error.message : error ?? 'The task failed.')
    .replace(/\b(bearer|token|api[_-]?key|authorization|password|secret)\b\s*[:=]?\s*\S+/gi, '$1 [redacted]')
    .slice(0, 300);
}

function terminalState(state: A2ATaskState): boolean {
  return state === 'completed' || state === 'canceled' || state === 'failed';
}

/** Handles A2A JSON-RPC requests: message/send, tasks/get and tasks/cancel. */
export class A2AHandler {
  private readonly tasks = new Map<string, RunningTask>();
  private readonly taskRunner: A2ATaskRunner;
  private readonly now: () => number;
  private readonly maxTasks: number;
  private readonly nextId: (prefix: 'task' | 'context' | 'message' | 'artifact') => string;
  private readonly policy: AdminPolicy;
  private readonly getPolicy?: () => AdminPolicy | null | undefined;
  private sequence = 0;

  constructor(options: A2AHandlerOptions) {
    if (!options || typeof options.taskRunner !== 'function') throw new Error('A task runner is required.');
    this.taskRunner = options.taskRunner;
    this.now = options.now ?? Date.now;
    this.maxTasks = Math.max(1, Math.min(1000, Math.floor(options.maxTasks ?? 200)));
    this.policy = options.policy ?? EMPTY_ADMIN_POLICY;
    this.getPolicy = options.getPolicy;
    this.nextId = options.generateId ?? ((prefix) => {
      this.sequence += 1;
      return `${prefix}-${this.sequence}`;
    });
  }

  private timestamp(): string {
    return new Date(this.now()).toISOString();
  }

  /** Removes finished tasks until there is room for one new task. Returns false when every slot is still running. */
  private roomForNewTask(): boolean {
    while (this.tasks.size >= this.maxTasks) {
      let removed = false;
      for (const [id, running] of this.tasks) {
        if (terminalState(running.task.status.state)) { this.tasks.delete(id); removed = true; break; }
      }
      if (!removed) return false;
    }
    return true;
  }

  private agentMessage(taskId: string, contextId: string, parts: A2APart[]): A2AMessage {
    return { kind: 'message', role: 'agent', parts, messageId: this.nextId('message'), taskId, contextId };
  }

  private errorResponse(id: string | number | null, code: number, message: string): JsonRpcResponse {
    return rpcError(id, code, message);
  }

  private parseMessage(raw: unknown): { ok: true; message: A2AMessage; text: string; data: Array<Record<string, unknown>> } | { ok: false; reason: string } {
    if (!isRecord(raw)) return { ok: false, reason: 'message must be an object.' };
    if (raw.role !== 'user') return { ok: false, reason: 'message.role must be user.' };
    if (!Array.isArray(raw.parts) || raw.parts.length === 0 || raw.parts.length > 50) return { ok: false, reason: 'message.parts must contain 1 to 50 parts.' };
    const parts: A2APart[] = [];
    for (const part of raw.parts) {
      if (!isRecord(part)) return { ok: false, reason: 'Each message part must be an object.' };
      if (part.kind === 'text' && typeof part.text === 'string' && part.text.length <= 200_000) parts.push({ kind: 'text', text: part.text });
      else if (part.kind === 'data' && isRecord(part.data)) parts.push({ kind: 'data', data: part.data });
      else return { ok: false, reason: 'Unsupported message part. Use kind text or data.' };
    }
    const textContent = parts.filter((part): part is { kind: 'text'; text: string } => part.kind === 'text').map((part) => part.text).join('\n');
    const data = parts.filter((part): part is { kind: 'data'; data: Record<string, unknown> } => part.kind === 'data').map((part) => part.data);
    if (!textContent.trim() && data.length === 0) return { ok: false, reason: 'The message has no text or data.' };
    const messageId = text(raw.messageId).slice(0, 100) || this.nextId('message');
    const contextId = text(raw.contextId).slice(0, 100) || this.nextId('context');
    return { ok: true, message: { kind: 'message', role: 'user', parts, messageId, contextId }, text: textContent, data };
  }

  private async runTask(input: { running: RunningTask; message: A2AMessage; textContent: string; data: Array<Record<string, unknown>> }): Promise<void> {
    const { running, message, textContent, data } = input;
    const { task, controller } = running;
    running.task.status = { state: 'working', timestamp: this.timestamp() };
    try {
      const result = await this.taskRunner({
        taskId: task.id, contextId: task.contextId, message, text: textContent, data, signal: controller.signal,
      });
      if (task.status.state === 'canceled') return;
      const parts: A2APart[] = [];
      if (result && typeof result.text === 'string') parts.push({ kind: 'text', text: result.text });
      if (result && result.data && isRecord(result.data)) parts.push({ kind: 'data', data: result.data });
      if (parts.length === 0) parts.push({ kind: 'text', text: '' });
      task.artifacts = [{ artifactId: this.nextId('artifact'), parts }];
      task.status = {
        state: 'completed', timestamp: this.timestamp(),
        message: this.agentMessage(task.id, task.contextId, parts),
      };
    } catch (error) {
      if (task.status.state === 'canceled') return;
      const failedMessage = this.agentMessage(task.id, task.contextId, [{ kind: 'text', text: safeError(error) }]);
      task.status = { state: 'failed', timestamp: this.timestamp(), message: failedMessage };
    }
  }

  private async handleMessageSend(id: string | number | null, params: unknown, externalSignal?: AbortSignal): Promise<JsonRpcResponse> {
    if (!isRecord(params)) return this.errorResponse(id, -32602, 'params must be an object.');
    const parsed = this.parseMessage(params.message);
    if (!parsed.ok) return this.errorResponse(id, -32602, parsed.reason);
    const policy = this.getPolicy ? this.getPolicy() : this.policy;
    if (policy) {
      const decision = evaluatePolicy(policy, { kind: 'tool', id: 'a2a', requiresNetwork: true });
      if (!decision.allowed) return this.errorResponse(id, -32000, decision.reason);
    }
    if (!this.roomForNewTask()) return this.errorResponse(id, -32000, 'The task limit is full with running tasks.');
    const taskId = this.nextId('task');
    const contextId = parsed.message.contextId ?? this.nextId('context');
    const controller = new AbortController();
    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) controller.abort();
      else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
    const userMessage: A2AMessage = { ...parsed.message, taskId, contextId };
    const task: A2ATask = {
      kind: 'task', id: taskId, contextId,
      status: { state: 'submitted', timestamp: this.timestamp() },
      artifacts: [], history: [userMessage],
    };
    const running: RunningTask = { task, controller };
    this.tasks.set(taskId, running);
    try {
      await this.runTask({ running, message: userMessage, textContent: parsed.text, data: parsed.data });
    } finally {
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }
    return { jsonrpc: '2.0', id, result: clone(task) };
  }

  private handleTasksGet(id: string | number | null, params: unknown): JsonRpcResponse {
    if (!isRecord(params) || typeof params.id !== 'string' || !params.id.trim()) return this.errorResponse(id, -32602, 'tasks/get needs an id.');
    const running = this.tasks.get(params.id);
    if (!running) return this.errorResponse(id, -32001, 'Task not found.');
    return { jsonrpc: '2.0', id, result: clone(running.task) };
  }

  private handleTasksCancel(id: string | number | null, params: unknown): JsonRpcResponse {
    if (!isRecord(params) || typeof params.id !== 'string' || !params.id.trim()) return this.errorResponse(id, -32602, 'tasks/cancel needs an id.');
    const running = this.tasks.get(params.id);
    if (!running) return this.errorResponse(id, -32001, 'Task not found.');
    if (!terminalState(running.task.status.state)) {
      running.controller.abort();
      running.task.status = { state: 'canceled', timestamp: this.timestamp() };
    }
    return { jsonrpc: '2.0', id, result: clone(running.task) };
  }

  /** Handles one JSON-RPC request. Always resolves to a JSON-RPC response; never throws. */
  async handle(raw: unknown, options: { signal?: AbortSignal } = {}): Promise<JsonRpcResponse> {
    let request: unknown = raw;
    if (typeof raw === 'string') {
      try { request = JSON.parse(raw); } catch { return rpcError(null, -32700, 'Parse error: the message is not valid JSON.'); }
    }
    if (!isRecord(request) || request.jsonrpc !== '2.0' || typeof request.method !== 'string') {
      return rpcError(null, -32600, 'Invalid JSON-RPC request.');
    }
    const rawId = request.id;
    if (rawId !== undefined && rawId !== null && typeof rawId !== 'string' && typeof rawId !== 'number') {
      return rpcError(null, -32600, 'Invalid JSON-RPC id.');
    }
    const id = rawId === undefined ? null : rawId;
    if (request.method === 'message/send') return this.handleMessageSend(id, request.params, options.signal);
    if (request.method === 'tasks/get') return this.handleTasksGet(id, request.params);
    if (request.method === 'tasks/cancel') return this.handleTasksCancel(id, request.params);
    return this.errorResponse(id, -32601, `Method not found: ${request.method.slice(0, 80)}`);
  }

  taskCount(): number { return this.tasks.size; }
}
