/**
 * Starts a chat from a role. A role is a saved agent: its instructions, its tool list and its preferred model. The new chat is
 * filed under the role, so its tools and instructions apply from the first message (chat tools read the agent's list when the chat
 * has none of its own).
 */
import { useAgentStore } from '../stores/agentStore';
import { useAppStore } from '../stores/appStore';
import { useChatStore } from '../stores/chatStore';

/** The new chat's id, or null when no role has that id. */
export function startChatFromRole(roleId: string): string | null {
  const role = useAgentStore.getState().agents.find((a) => a.id === roleId);
  if (!role) return null;
  const chats = useChatStore.getState();
  const id = chats.createConversation(role.modelId ?? useAppStore.getState().activeModelId ?? '', role.name);
  chats.setConversationAgent(id, role.id);
  return id;
}
