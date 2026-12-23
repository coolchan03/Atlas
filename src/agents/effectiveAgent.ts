/**
 * One agent resolver for the whole app (audit AG01 and AG15). The system prompt, tools, skills, model, memory and
 * project scope must agree on who answers a chat. Before this module, the prompt fell back to the globally active
 * agent while the tool list used only the chat's own agent. Now both read this file.
 *
 * Precedence, highest first:
 * 1. The agent picked for this chat, when it still exists.
 * 2. The saved snapshot of a deleted chat agent (so old chats keep their personality; audit AG16).
 * 3. The globally active agent.
 * 4. No agent: the project prompt or the app default prompt answers.
 *
 * The result is frozen: it is the effective context for one turn and nothing can change it halfway through a reply.
 */
import type { Agent } from '../stores/agentStore';

export type EffectiveChatLike = {
  id?: string;
  agentId?: string | null;
  projectId?: string | null;
  isPrivate?: boolean;
  pinVerifier?: string;
  protectedBlob?: string;
  enabledTools?: string[];
  agentMode?: boolean;
};

export type EffectiveProjectLike = {
  id?: string;
  kind?: string;
  toolPreset?: string;
  pinVerifier?: string;
  protectedBlob?: string;
};

export interface EffectiveAgentInput {
  /** The chat to resolve. When left undefined, the open chat is read from the chat store. */
  conversationId?: string;
  chat?: EffectiveChatLike | null;
  project?: EffectiveProjectLike | null;
  /** Injected state for deterministic tests; the live stores are used when a field is left undefined. */
  agents?: Agent[];
  activeAgentId?: string | null;
  archivedAgents?: Record<string, Agent>;
  safeMode?: boolean;
  appDefaults?: string[];
  /** Server-side caller can pass the project tool preset resolved elsewhere. */
  projectKind?: string;
}

export type AgentSource = 'chat' | 'global' | 'archived' | 'none';

export interface EffectiveAgentContext {
  readonly chatId: string | null;
  readonly agent: Agent | null;
  readonly agentId: string | null;
  /** Where the agent came from. 'archived' means the chat's agent was deleted and its snapshot still answers. */
  readonly agentSource: AgentSource;
  readonly requestedChatAgentId: string | null;
  /** A chat agent id that no longer exists in the active list or the archive. */
  readonly missingAgentId: string | null;
  readonly project: EffectiveProjectLike | null;
  readonly projectId: string | null;
  readonly projectKind: string | undefined;
  readonly projectToolPreset: string;
  readonly inProject: boolean;
  readonly privateChat: boolean;
  readonly sessionOnly: boolean;
  readonly privateMemory: boolean;
  readonly agentMode: boolean;
  readonly toolSource: 'chat' | 'agent' | 'app';
  readonly chatTools: readonly string[] | null;
  readonly agentTools: readonly string[] | null;
  readonly defaultTools: readonly string[];
  readonly safeMode: boolean;
  readonly toolDenials: readonly string[];
  readonly memoryScope: 'private' | 'normal';
  readonly preferredModelId: string | null;
  /** Plain-language reasons for each choice, for the Work center and debugging. */
  readonly reasoning: readonly string[];
}

interface LiveAgentState {
  agents: Agent[];
  activeAgentId: string | null;
  archivedAgents: Record<string, Agent>;
}

function liveAgents(input: EffectiveAgentInput): LiveAgentState {
  if (input.agents !== undefined && input.activeAgentId !== undefined && input.archivedAgents !== undefined) {
    return { agents: input.agents, activeAgentId: input.activeAgentId, archivedAgents: input.archivedAgents };
  }
  try {
    const live = (require('../stores/agentStore') as typeof import('../stores/agentStore')).useAgentStore.getState();
    return {
      agents: input.agents ?? live.agents,
      activeAgentId: input.activeAgentId !== undefined ? input.activeAgentId : live.activeAgentId,
      archivedAgents: input.archivedAgents ?? live.archivedAgents ?? {},
    };
  } catch {
    return { agents: input.agents ?? [], activeAgentId: input.activeAgentId ?? null, archivedAgents: input.archivedAgents ?? {} };
  }
}

function liveChat(input: EffectiveAgentInput): EffectiveChatLike | null {
  if (input.chat !== undefined) return input.chat;
  try {
    const chat = (require('../stores/chatStore') as typeof import('../stores/chatStore')).useChatStore.getState();
    const id = input.conversationId ?? chat.activeConversationId;
    return chat.conversations.find((c: { id: string }) => c.id === id) ?? null;
  } catch {
    return null;
  }
}

function liveProject(chat: EffectiveChatLike | null, input: EffectiveAgentInput): EffectiveProjectLike | null {
  if (input.project !== undefined) return input.project;
  if (input.projectKind !== undefined) return { kind: input.projectKind };
  if (!chat?.projectId || chat.isPrivate) return null;
  try {
    return (require('../stores/projectStore') as typeof import('../stores/projectStore')).useProjectStore.getState().getProject(chat.projectId) ?? null;
  } catch {
    return null;
  }
}

function liveDefaults(input: EffectiveAgentInput): { safeMode: boolean; appDefaults: string[] } {
  if (input.safeMode !== undefined && input.appDefaults !== undefined) return { safeMode: input.safeMode, appDefaults: input.appDefaults };
  try {
    const settings = (require('../stores/appStore') as typeof import('../stores/appStore')).useAppStore.getState().settings;
    return {
      safeMode: input.safeMode ?? !!settings?.safeMode,
      appDefaults: input.appDefaults ?? settings?.enabledTools ?? [],
    };
  } catch {
    return { safeMode: input.safeMode ?? false, appDefaults: input.appDefaults ?? [] };
  }
}

function presetOf(project: EffectiveProjectLike | null): string {
  try {
    const { toolPresetOf } = require('../projects/toolPreset') as typeof import('../projects/toolPreset');
    return toolPresetOf(project?.toolPreset);
  } catch {
    return project?.toolPreset || 'act';
  }
}

interface Identity {
  agent: Agent | null;
  source: AgentSource;
  missingAgentId: string | null;
  reasoning: string[];
}

function resolveIdentity(chat: EffectiveChatLike | null, state: LiveAgentState): Identity {
  const requested = chat?.agentId ?? null;
  const reasoning: string[] = [];
  if (requested) {
    const found = state.agents.find((a) => a.id === requested);
    if (found) {
      const shadowed = state.activeAgentId && state.activeAgentId !== requested ? state.activeAgentId : null;
      if (shadowed) reasoning.push(`Chat agent "${found.name}" wins over the globally active agent "${shadowed}".`);
      else reasoning.push(`Chat agent "${found.name}" answers this chat.`);
      return { agent: found, source: 'chat', missingAgentId: null, reasoning };
    }
    const archived = state.archivedAgents[requested];
    if (archived) {
      reasoning.push(`Chat agent "${archived.name}" was deleted: its saved snapshot still answers this chat.`);
      return { agent: archived, source: 'archived', missingAgentId: null, reasoning };
    }
  }
  if (state.activeAgentId) {
    const active = state.agents.find((a) => a.id === state.activeAgentId);
    if (active) {
      const why = requested ? `Chat agent "${requested}" no longer exists;` : 'No agent is picked for this chat;';
      reasoning.push(`${why} the globally active agent "${active.name}" applies.`);
      return { agent: active, source: 'global', missingAgentId: requested, reasoning };
    }
  }
  if (requested) reasoning.push(`Chat agent "${requested}" no longer exists and no global agent is active: the project or app default prompt is used.`);
  else reasoning.push('No agent is picked: the project or app default prompt is used.');
  return { agent: null, source: 'none', missingAgentId: requested, reasoning };
}

function denialsFor(flags: { safeMode: boolean; inProject: boolean; projectKind?: string; sessionOnly: boolean; preset: string; agentMode: boolean; privateMemory: boolean }): string[] {
  const lines: string[] = [];
  if (flags.safeMode) lines.push('All tools are denied: safe mode is on.');
  lines.push(flags.inProject
    ? `Project tools are limited to the ${flags.projectKind ?? 'general'} project kind.`
    : 'Project tools are denied: this chat is not in a project.');
  if (flags.sessionOnly) lines.push('Background tools are denied in a private or sealed chat.');
  lines.push('Coding tools are denied unless the effective agent is the Coder.');
  if (flags.preset !== 'act') lines.push(`The project tool preset "${flags.preset}" narrows the tool list.`);
  if (flags.agentMode) lines.push('Agent mode adds the computer-use tool group for this platform.');
  if (flags.privateMemory) lines.push('Private memory scope: personal facts, journal entries and other agents\' memories are denied.');
  return lines;
}

interface ScopeFlags { privateChat: boolean; privateMemory: boolean; projectId: string | null; preset: string }

function scopeFlags(chat: EffectiveChatLike | null, project: EffectiveProjectLike | null, input: EffectiveAgentInput): ScopeFlags {
  const privateChat = !!chat?.isPrivate || !!chat?.pinVerifier || !!chat?.protectedBlob;
  const protectedProject = !!project?.pinVerifier || !!project?.protectedBlob;
  const scopeMismatch = !!(input.conversationId && chat?.id && chat.id !== input.conversationId);
  const privateMemory = scopeMismatch || privateChat || protectedProject || !!(chat?.projectId && !chat?.isPrivate && !project);
  return { privateChat, privateMemory, projectId: chat?.isPrivate ? null : (chat?.projectId ?? null), preset: presetOf(project) };
}

function toolListsFor(chat: EffectiveChatLike | null, agent: Agent | null): { chatTools: readonly string[] | null; agentTools: readonly string[] | null; toolSource: 'chat' | 'agent' | 'app' } {
  const chatTools = Array.isArray(chat?.enabledTools) ? Object.freeze([...chat!.enabledTools!]) : null;
  const agentTools = Array.isArray(agent?.enabledTools) ? Object.freeze([...agent!.enabledTools!]) : null;
  const toolSource = chatTools ? 'chat' : agentTools ? 'agent' : 'app';
  return { chatTools, agentTools, toolSource };
}

function reasoningFor(identity: Identity, toolSource: 'chat' | 'agent' | 'app', privateMemory: boolean): string[] {
  const sourceLine = toolSource === 'chat'
    ? 'Tools: this chat has its own saved tool list.'
    : toolSource === 'agent' ? `Tools: from agent "${identity.agent?.name ?? ''}".` : 'Tools: from the app-wide tool settings.';
  return [...identity.reasoning, sourceLine, privateMemory ? 'Memory scope is private (no personal facts or journals).' : 'Memory scope is normal.'];
}

/** The immutable effective context for a chat, a synthetic chat object, or the open chat. */
export function resolveEffectiveContext(input: EffectiveAgentInput = {}): EffectiveAgentContext {
  const chat = liveChat(input);
  const state = liveAgents(input);
  const project = liveProject(chat, input);
  const defaults = liveDefaults(input);
  const identity = resolveIdentity(chat, state);
  const scope = scopeFlags(chat, project, input);
  const lists = toolListsFor(chat, identity.agent);
  const denials = denialsFor({
    safeMode: defaults.safeMode, inProject: !!scope.projectId, projectKind: project?.kind,
    sessionOnly: scope.privateChat, preset: scope.preset, agentMode: !!chat?.agentMode, privateMemory: scope.privateMemory,
  });
  return Object.freeze({
    chatId: chat?.id ?? null,
    agent: identity.agent,
    agentId: identity.agent?.id ?? null,
    agentSource: identity.source,
    requestedChatAgentId: chat?.agentId ?? null,
    missingAgentId: identity.missingAgentId,
    project: project ? Object.freeze({ ...project }) : null,
    projectId: scope.projectId,
    projectKind: project?.kind,
    projectToolPreset: scope.preset,
    inProject: !!scope.projectId,
    privateChat: scope.privateChat,
    sessionOnly: scope.privateChat,
    privateMemory: scope.privateMemory,
    agentMode: !!chat?.agentMode,
    toolSource: lists.toolSource,
    chatTools: lists.chatTools,
    agentTools: lists.agentTools,
    defaultTools: Object.freeze([...defaults.appDefaults]),
    safeMode: defaults.safeMode,
    toolDenials: Object.freeze(denials),
    memoryScope: scope.privateMemory ? 'private' : 'normal',
    preferredModelId: identity.agent?.modelId ?? null,
    reasoning: Object.freeze(reasoningFor(identity, lists.toolSource, scope.privateMemory)),
  });
}

/** Resolve the open chat, or a named chat, from the live stores. */
export function liveEffectiveContext(conversationId?: string): EffectiveAgentContext {
  return resolveEffectiveContext(conversationId ? { conversationId } : {});
}

/** The tool list base for a chat: its own list, else the effective agent's list, else the app defaults. */
export function baseToolsForChat(chat: EffectiveChatLike | null, input: Omit<EffectiveAgentInput, 'chat'> = {}): { tools: string[]; source: 'chat' | 'agent' | 'app'; context: EffectiveAgentContext } {
  const context = resolveEffectiveContext({ ...input, chat });
  const tools = context.chatTools ? [...context.chatTools] : context.agentTools ? [...context.agentTools] : [...context.defaultTools];
  return { tools, source: context.toolSource, context };
}

/** Human-readable lines that explain who answers, with which tools and memory scope. */
export function explainEffectiveContext(context: EffectiveAgentContext): string[] {
  const modelNote = context.agent?.modelId ? `, preferred model ${context.agent.modelId}` : '';
  const who = context.agent
    ? `Agent: ${context.agent.name} (${context.agentSource}${modelNote}).`
    : 'Agent: none (project or app default prompt).';
  const project = context.inProject
    ? `Project: ${context.projectId} (${context.projectKind ?? 'general'}; preset ${context.projectToolPreset}).`
    : 'Project: none.';
  return [who, project, ...context.reasoning, ...context.toolDenials];
}

/** The effective agent id for a skill lookup (skills/agentSkills.ts should call this instead of reading chat.agentId). */
export function effectiveAgentIdForChat(chat: EffectiveChatLike | null, input: Omit<EffectiveAgentInput, 'chat'> = {}): string | null {
  return resolveEffectiveContext({ ...input, chat }).agentId;
}
