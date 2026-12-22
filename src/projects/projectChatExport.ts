/**
 * The chats a project's Markdown export may include: a chat that is locked with its own PIN stays out until it is unlocked.
 * The project screen hides the messages of a locked chat, so exporting must hide them too.
 */
export function exportableProjectChats<T extends { id: string; pinVerifier?: string }>(
  chats: readonly T[],
  isUnlocked: (id: string) => boolean,
): T[] {
  return chats.filter((chat) => !chat.pinVerifier || isUnlocked(chat.id));
}
