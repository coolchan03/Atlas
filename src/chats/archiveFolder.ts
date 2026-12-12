import { useChatStore } from '../stores/chatStore';
import type { Conversation } from '../types';

/** Archives every visible, unarchived chat in one project folder. Each chat can still be unarchived from the list. */
export function archiveVisibleFolder(visible: Conversation[], projectId: string): void {
  const store = useChatStore.getState();
  visible.filter(c => c.projectId === projectId && !c.isArchived).forEach(c => store.setConversationArchived(c.id, true));
}
