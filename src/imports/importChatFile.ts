/** Writes one chat read from a file into Chats, as a new chat. The existing chats are not changed. */
import { parseChatFile } from './chatFile';
import { useChatStore } from '../stores/chatStore';
import { useAppStore } from '../stores/appStore';

export function importChatFile(text: string): { conversationId: string; title: string; turns: number } {
  const chat = parseChatFile(text);
  const app = useAppStore.getState();
  const modelId = app.activeModelId ?? app.loadedTextModelId ?? '';
  const store = useChatStore.getState();
  // Creating a chat makes it the active one. An import must not move the user off the chat they were in.
  const previous = store.activeConversationId;
  const conversationId = store.createConversation(modelId, chat.title);
  for (const turn of chat.turns) store.addMessage(conversationId, { role: turn.role, content: turn.content });
  useChatStore.setState({ activeConversationId: previous });
  return { conversationId, title: chat.title, turns: chat.turns.length };
}
