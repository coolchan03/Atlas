import { useChatStore } from '../stores/chatStore';
import { agentModeOffered } from '../platform/agentScope';
import { activeTextModelIdForChat } from './activeTextModel';

/**
 * Makes an agent mode chat with no project and makes it the active chat. Used by the Agent mode buttons, the Windows menu
 * and the keyboard shortcut, so every place starts it the same way. Returns the new chat's id, or null when there is no model.
 */
export function startAgentChat(modelId?: string | null, projectId?: string, agentId?: string | null): string | null {
  const model = modelId ?? activeTextModelIdForChat();
  if (!model) return null;
  const chats = useChatStore.getState();
  // Where Agent mode is not offered, the same entry points open an ordinary chat.
  const agent = agentModeOffered();
  const id = chats.createConversation(model, agent ? 'New agent chat' : undefined, projectId, false, agent ? 'agent' : 'chat');
  if (agentId) chats.setConversationAgent(id, agentId);
  if (agent) chats.setConversationAgentMode(id, true);
  chats.setActiveConversation(id);
  return id;
}
