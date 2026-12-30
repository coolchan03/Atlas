/** Starts a chat from anywhere, with words already in the box and the right tools on for that chat only. */
import { useAppStore } from '../stores/appStore';
import { useChatStore } from '../stores/chatStore';

export function startChatWith(navigation: { navigate: (name: string, params: object) => void }, start: { starter: string; tools: string[] }): void {
  const app = useAppStore.getState();
  const modelId = app.activeModelId || app.downloadedModels[0]?.id;
  if (!modelId) { navigation.navigate('Chat', { starter: start.starter, scopedTools: start.tools }); return; }
  const chats = useChatStore.getState();
  const id = chats.createConversation(modelId);
  chats.setConversationTools(id, Array.from(new Set([...(app.settings.enabledTools ?? []), ...start.tools])));
  navigation.navigate('Chat', { conversationId: id, starter: start.starter });
}
