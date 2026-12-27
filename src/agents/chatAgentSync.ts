/** Helpers that keep a chat's effective agent and preferred model in step without growing chatStore over its size cap. */
import type { Conversation } from '../types';

/** Apply an agent's preferred model now, with an observable fallback notice when it cannot be used (audit AG08). */
export function applyChatAgentModel(agentId: string | null | undefined): void {
  if (!agentId) return;
  try { void require('./agentModel').applyAgentModel(agentId).catch(() => undefined); } catch { /* model helper not ready */ }
}

/** Apply the preferred model of the chat's effective agent (chat agent, archived snapshot, then global agent). */
export function applyEffectiveAgentModelForChat(chat: Partial<Conversation> | null | undefined): void {
  try {
    const state = require('../stores/agentStore').useAgentStore.getState();
    const ctx = require('./effectiveAgent').resolveEffectiveContext({ chat, agents: state.agents, activeAgentId: state.activeAgentId, archivedAgents: state.archivedAgents });
    applyChatAgentModel(ctx.agent?.id);
  } catch { /* stores not ready */ }
}

/** Pure: move chats that use one agent to another agent (null = project or app default prompt). Audit AG16. */
export function reassignAgentConversations(conversations: Conversation[], fromAgentId: string, toAgentId: string | null): Conversation[] {
  const nextUpdatedAt = (require('../stores/chatRestore') as typeof import('../stores/chatRestore')).nextUpdatedAt;
  return conversations.map((conv) => (conv.agentId === fromAgentId
    ? { ...conv, agentId: toAgentId ?? undefined, updatedAt: nextUpdatedAt(conv.updatedAt) }
    : conv));
}
