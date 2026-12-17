import { useChatStore } from '../../stores/chatStore';
import { useArtifacts } from '../../artifacts/store';

/**
 * Keeps a code block from the open chat in Artifacts, linked to the reply it came from, and opens it there. Only an ordinary
 * chat's finished reply can be saved: the artifact store refuses private and locked chats, so their code stays in the chat.
 */
export function saveCodeToArtifacts(code: string, title: string, openIt = false): string {
  const chat = useChatStore.getState().getActiveConversation?.();
  const message = chat ? [...chat.messages].reverse().find((m) => m.role === 'assistant' && typeof m.content === 'string' && m.content.includes(code)) : undefined;
  if (!chat || !message) throw new Error('Only code from a finished reply in this chat can be saved.');
  const id = useArtifacts.getState().create({ title: title.trim().slice(0, 100) || 'Code', format: 'text', text: code, source: { conversationId: chat.id, messageId: message.id } });
  if (openIt) require('../../utils/navigationRef').navigationRef.navigate('Artifacts', { artifactId: id });
  return id;
}
