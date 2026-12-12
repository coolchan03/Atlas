/**
 * A chat deleted on the other phone goes to Recently deleted here, so a sync never removes it for good.
 * Kept apart from index.ts, which is already at the file-length limit.
 */
export function keepRemovedChats(chats: Array<{ id: string; title?: string }>): void {
  if (!chats.length) return;
  const { useTrash } = require('../../trash/trash');
  for (const chat of chats) {
    useTrash.getState().add({ kind: 'chat', originalId: chat.id, title: chat.title || 'Chat', payload: chat });
  }
}
