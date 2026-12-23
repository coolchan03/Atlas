/** Live store adapters for the pure effective-agent resolver. */
import { resolveEffectiveContext, type EffectiveAgentContext, type EffectiveAgentInput, type EffectiveChatLike } from './effectiveAgent';

function liveChatFor(input: EffectiveAgentInput): EffectiveChatLike | null | undefined {
  if (input.chat !== undefined) return input.chat;
  try {
    const store = (require('../stores/chatStore') as typeof import('../stores/chatStore')).useChatStore.getState();
    const id = input.conversationId ?? store.activeConversationId;
    return store.conversations.find((c: { id: string }) => c.id === id) ?? null;
  } catch { return null; }
}

function liveAgentsFor(input: EffectiveAgentInput): Pick<EffectiveAgentInput, 'agents' | 'activeAgentId' | 'archivedAgents'> {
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

function liveProjectFor(input: EffectiveAgentInput, chat: EffectiveChatLike | null | undefined): EffectiveAgentInput['project'] {
  if (input.project !== undefined || input.projectKind !== undefined) return input.project;
  try {
    return chat?.projectId && !chat.isPrivate
      ? (require('../stores/projectStore') as typeof import('../stores/projectStore')).useProjectStore.getState().getProject(chat.projectId) ?? null
      : null;
  } catch { return null; }
}

function liveSettingsFor(input: EffectiveAgentInput): Pick<EffectiveAgentInput, 'safeMode' | 'appDefaults'> {
  if (input.safeMode !== undefined && input.appDefaults !== undefined) return { safeMode: input.safeMode, appDefaults: input.appDefaults };
  try {
    const settings = (require('../stores/appStore') as typeof import('../stores/appStore')).useAppStore.getState().settings;
    return { safeMode: input.safeMode ?? !!settings?.safeMode, appDefaults: input.appDefaults ?? settings?.enabledTools ?? [] };
  } catch {
    return { safeMode: input.safeMode ?? false, appDefaults: input.appDefaults ?? [] };
  }
}

function readLive(input: EffectiveAgentInput): EffectiveAgentInput {
  const chat = liveChatFor(input);
  return {
    ...input,
    chat,
    project: liveProjectFor(input, chat),
    ...liveAgentsFor(input),
    ...liveSettingsFor(input),
  };
}

/** Resolve the open chat, or a named chat, from the live stores. */
export function liveEffectiveContext(conversationId?: string): EffectiveAgentContext {
  return resolveEffectiveContext(readLive(conversationId ? { conversationId } : {}));
}

/** Resolve a context, filling any field the caller did not pass from the live stores. */
export function resolveLiveEffectiveContext(input: EffectiveAgentInput = {}): EffectiveAgentContext {
  return resolveEffectiveContext(readLive(input));
}

/** The effective agent id for a chat using live stores for anything not passed in. */
export function effectiveAgentIdForChatLive(chat: EffectiveChatLike | null, input: Omit<EffectiveAgentInput, 'chat'> = {}): string | null {
  return resolveEffectiveContext(readLive({ ...input, chat })).agentId;
}
