/**
 * Shared agent-context, tool-schema and model-routing adapters (audit H30).
 *
 * The effective-agent resolver (`src/agents/effectiveAgent.ts`) already decides agent, tools, memory scope and preferred
 * model. This adapter turns that context into one small frozen value, and gives one model-route rule and one schema
 * builder, so chat, teams, roles and scheduled runs pass the same context and get the same tool schemas and fallbacks.
 * Pure: callers pass the context in.
 */
import { openAIFunctionSchema, toolJsonSchema } from '../tools/schemaRepair';
import type { ToolDefinition } from '../tools/types';
import type { ToolSchema } from '../toolCallSchemaCheck';

/** The parts of EffectiveAgentContext this adapter reads. Extra fields are ignored. */
export interface EffectiveContextLike {
  chatId?: string | null;
  agentId?: string | null;
  agent?: { id: string; name?: string; modelId?: string | null } | null;
  agentSource?: string;
  projectId?: string | null;
  projectKind?: string;
  toolSource?: string;
  chatTools?: readonly string[] | null;
  agentTools?: readonly string[] | null;
  defaultTools?: readonly string[];
  safeMode?: boolean;
  toolDenials?: readonly string[];
  privateChat?: boolean;
  privateMemory?: boolean;
  memoryScope?: 'private' | 'normal';
  preferredModelId?: string | null;
  reasoning?: readonly string[];
}

export interface SharedAgentContext {
  readonly chatId: string | null;
  readonly agentId: string | null;
  readonly agentName: string | null;
  readonly agentSource: string;
  readonly projectId: string | null;
  readonly projectKind: string | null;
  readonly toolSource: 'chat' | 'agent' | 'app';
  readonly tools: readonly string[];
  readonly toolDenials: readonly string[];
  readonly safeMode: boolean;
  readonly privateMemory: boolean;
  readonly memoryScope: 'private' | 'normal';
  readonly preferredModelId: string | null;
  readonly reasoning: readonly string[];
}

const pathsFrom = (value: string | undefined): 'chat' | 'agent' | 'app' =>
  (value === 'chat' || value === 'agent' ? value : 'app');

/** One frozen context for every path. Tools come from the chat list, else the agent list, else the app defaults. */
export function sharedAgentContext(context: EffectiveContextLike = {}): SharedAgentContext {
  const toolSource = pathsFrom(context.toolSource);
  const tools = context.chatTools ?? context.agentTools ?? context.defaultTools ?? [];
  // Any sign of a private chat keeps memory private; a later path cannot relax it.
  const privateMemory = context.privateChat === true || context.memoryScope === 'private' || context.privateMemory === true;
  return Object.freeze({
    chatId: context.chatId ?? null,
    agentId: context.agentId ?? context.agent?.id ?? null,
    agentName: context.agent?.name ?? null,
    agentSource: context.agentSource ?? 'none',
    projectId: context.projectId ?? null,
    projectKind: context.projectKind ?? null,
    toolSource,
    tools: Object.freeze([...tools]),
    toolDenials: Object.freeze([...(context.toolDenials ?? [])]),
    safeMode: context.safeMode === true,
    privateMemory,
    memoryScope: privateMemory ? 'private' : 'normal',
    preferredModelId: context.preferredModelId ?? context.agent?.modelId ?? null,
    reasoning: Object.freeze([...(context.reasoning ?? [])]),
  });
}

/** True when every field that decides behaviour matches between two contexts (ignores the free-text reasons and chat id). */
export function contextsAgree(a: SharedAgentContext, b: SharedAgentContext): boolean {
  const sameList = (left: readonly string[], right: readonly string[]) =>
    left.length === right.length && left.every((value, index) => value === right[index]);
  return a.agentId === b.agentId && a.projectId === b.projectId && a.toolSource === b.toolSource
    && sameList(a.tools, b.tools) && sameList(a.toolDenials, b.toolDenials)
    && a.safeMode === b.safeMode && a.memoryScope === b.memoryScope
    && a.preferredModelId === b.preferredModelId;
}

export type ModelRouteKind = 'preferred-local' | 'preferred-remote' | 'fallback' | 'none';

export interface ModelRouteRequest {
  preferredModelId?: string | null;
  localModelIds?: readonly string[];
  remoteModelIds?: readonly string[];
}

export interface ModelRoute {
  readonly modelId: string | null;
  readonly kind: ModelRouteKind;
  readonly fallback: boolean;
  readonly reason: string;
}

/** One model-route rule: use the agent's preferred model when it is present; otherwise keep the current model and say why. */
export function routeSharedModel(request: ModelRouteRequest): ModelRoute {
  const preferred = String(request.preferredModelId ?? '').trim();
  if (!preferred) {
    return Object.freeze({ modelId: null, kind: 'none', fallback: false, reason: 'This agent has no preferred model; the current model stays in use.' });
  }
  if ((request.localModelIds ?? []).includes(preferred)) {
    return Object.freeze({ modelId: preferred, kind: 'preferred-local', fallback: false, reason: `The preferred local model "${preferred}" is ready.` });
  }
  if ((request.remoteModelIds ?? []).includes(preferred)) {
    return Object.freeze({ modelId: preferred, kind: 'preferred-remote', fallback: false, reason: `The preferred remote model "${preferred}" is ready.` });
  }
  return Object.freeze({
    modelId: null, kind: 'fallback', fallback: true,
    reason: `The preferred model "${preferred}" is not available here, so the current model is used.`,
  });
}

/** The nested JSON schema for a tool (nested objects, arrays, enums kept). Same builder for every path. */
export const sharedToolParameters = (tool: Pick<ToolDefinition, 'parameters'>): ToolSchema => toolJsonSchema(tool);

/** The OpenAI-style function schema sent to remote models. Same builder for every path. */
export const sharedOpenAIToolSchema = (tool: ToolDefinition) => openAIFunctionSchema(tool);
