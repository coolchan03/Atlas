import { useState } from 'react';
import { useChatStore } from '../stores/chatStore';
import { showAlert, hideAlert, type AlertState } from '../utils/alertState';
import { applyBulkChatAction, type BulkChatAction } from './bulkChats';

/** Select mode for the chats list: which chats are picked, and the bulk actions on them. */
export function useChatSelection(setAlertState: (state: AlertState) => void) {
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const togglePick = (id: string) => setPicked((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const stopSelecting = () => { setSelecting(false); setPicked(new Set()); };
  const startSelecting = (id?: string) => { setSelecting(true); if (id) togglePick(id); };
  const api = {
    archive: (id: string, archived: boolean) => useChatStore.getState().setConversationArchived(id, archived),
    remove: (id: string) => useChatStore.getState().deleteConversation(id),
    moveToProject: (id: string, projectId: string | null) => useChatStore.getState().setConversationProject(id, projectId),
  };
  const runBulk = (action: BulkChatAction) => {
    const ids = [...picked];
    if (!ids.length) return;
    const run = () => { applyBulkChatAction({ action, ids }, api); stopSelecting(); };
    if (action === 'delete') {
      setAlertState(showAlert('Delete these chats?', `${ids.length} chat${ids.length === 1 ? '' : 's'} will be deleted.`, [
        { text: 'Cancel', style: 'cancel', onPress: () => setAlertState(hideAlert()) },
        { text: 'Delete', style: 'destructive', onPress: () => { setAlertState(hideAlert()); run(); } },
      ]));
    }
    else run();
  };
  const toggleSelecting = () => (selecting ? stopSelecting() : startSelecting());
  return { selecting, picked, togglePick, startSelecting, stopSelecting, runBulk, toggleSelecting };
}
