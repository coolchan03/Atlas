/** The numbered sources a reply was written from, as lines to put under it. */
function sourceLines(m: Message): string[] {
  return (m.generationMeta?.sources ?? []).map((s, i) => `${i + 1}. ${s.title}`);
}

// Markdown copies of a chat (with dates and sources) are built in services/chatDocument.ts.
import type { Conversation, Message } from '../types';

/** The same chat as plain text for a .txt file: no Markdown marks, just who said what. */
export function conversationToPlainText(conversation: Pick<Conversation, 'title' | 'messages'>): string {
  const turns = conversation.messages
    .filter(m => (m.role === 'user' || m.role === 'assistant') && !m.isSystemInfo && m.content.trim())
    .map(m => {
      const images = m.attachments?.filter(a => a.type === 'image').length ?? 0;
      const note = images ? `\n(${images} image${images > 1 ? 's' : ''} not included)` : '';
      const src = sourceLines(m);
      return `${m.role === 'user' ? 'You' : 'Atlantis'}: ${m.content.trim()}${note}${src.length ? '\nSources: '.concat(String(src.join('; '))) : ''}`;
    });
  return `${conversation.title.trim() || 'Chat'}\n\n${turns.join('\n\n')}\n`;
}

/** True when there is anything to share. */
export function hasShareableTurns(conversation: Pick<Conversation, 'messages'>): boolean {
  return conversation.messages.some(m => (m.role === 'user' || m.role === 'assistant') && !m.isSystemInfo && m.content.trim());
}
