/** Writes one chat read from a file into Chats, as a new chat. The existing chats are not changed. */
import { parseChatFile } from './chatFile';
import { useChatStore } from '../stores/chatStore';
import { useAppStore } from '../stores/appStore';

export function importChatFile(text: string): { conversationId: string; title: string; turns: number } {
  const chat = parseChatFile(text);
  const app = useAppStore.getState();
  const modelId = app.activeModelId ?? app.loadedTextModelId ?? '';
  const store = useChatStore.getState();
  const conversationId = store.createConversation(modelId, chat.title);
  for (const turn of chat.turns) store.addMessage(conversationId, { role: turn.role, content: turn.content });
  return { conversationId, title: chat.title, turns: chat.turns.length };
}
