/**
 * A chat left with nothing in it is removed when the person starts or opens another chat (device feedback row 29). Chats in a
 * project, private chats and the chat being opened are kept. Generic over the few fields it reads, so it imports no store.
 */
export interface BlankCheckable {
  id: string;
  messages: unknown[];
  projectId?: string;
  isPrivate?: boolean;
}

export function withoutBlankChats<T extends BlankCheckable>(conversations: T[], ...keep: Array<string | null | undefined>): T[] {
  const kept = new Set(keep.filter(Boolean));
  return conversations.filter((c) => kept.has(c.id) || c.messages.length > 0 || !!c.projectId || !!c.isPrivate);
}
