import { useChatStore } from '../stores/chatStore';
import { useAppStore } from '../stores/appStore';

/**
 * Makes a coding chat with no project and makes it the active chat. Used by the Chats list button and the keyboard shortcut,
 * so both start it the same way. Returns the new chat's id, or null when there is no model to start it with.
 */
export function startCodingChat(modelId?: string | null, projectId?: string): string | null {
  const model = modelId ?? useAppStore.getState().activeModelId;
  if (!model) return null;
  const chats = useChatStore.getState();
  const id = chats.createConversation(model, undefined, projectId, false, 'coding');
  chats.setActiveConversation(id);
  return id;
}
