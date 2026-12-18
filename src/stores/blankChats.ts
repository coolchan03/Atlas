import type { Conversation } from '../types';

/**
 * A chat left with nothing in it is removed when the person starts or opens another chat (device feedback row 29). Chats in a
 * project, private chats and the chat being opened are kept.
 */
export function withoutBlankChats(conversations: Conversation[], ...keep: Array<string | null | undefined>): Conversation[] {
  const kept = new Set(keep.filter(Boolean));
  return conversations.filter((c) => kept.has(c.id) || c.messages.length > 0 || !!c.projectId || c.isPrivate);
}
