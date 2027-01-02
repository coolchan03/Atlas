import { useState } from 'react';
import { useChatStore } from '../stores/chatStore';
import { useProjectStore } from '../stores/projectStore';
import { showAlert, hideAlert, type AlertState } from '../utils/alertState';
import { applyBulkChatAction, bulkChatIds, type BulkChatAction } from './bulkChats';
import { offerBulkUndo, snapshotBulkChange } from './undoBulkChats';
import { deleteChatPermanently } from './undoDelete';

/**
 * Select mode for the chats list: which chats and project folders are picked, and the bulk actions on them. Selection
 * starts from a long press on a chat or a folder; there is no select button.
 */
export function useChatSelection(
  setAlertState: (state: AlertState) => void,
  visibleChats: ReadonlyArray<{ id: string; projectId?: string | null }>,
) {
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [pickedProjects, setPickedProjects] = useState<Set<string>>(new Set());
  const togglePick = (id: string) => setPicked((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const togglePickProject = (projectId: string) => setPickedProjects((prev) => { const next = new Set(prev); if (next.has(projectId)) next.delete(projectId); else next.add(projectId); return next; });
  const stopSelecting = () => { setSelecting(false); setPicked(new Set()); setPickedProjects(new Set()); };
  const startSelecting = (id?: string) => { setSelecting(true); if (id) togglePick(id); };
  const startSelectingProject = (projectId: string) => { setSelecting(true); setPickedProjects((prev) => new Set(prev).add(projectId)); };
  const api = {
    archive: (id: string, archived: boolean) => useChatStore.getState().setConversationArchived(id, archived),
    remove: (id: string) => deleteChatPermanently(id),
    moveToProject: (id: string, projectId: string | null) => useChatStore.getState().setConversationProject(id, projectId),
  };
  const runBulk = (action: BulkChatAction) => {
    // Only the chats on screen are picked: a folder selected in the archived view acts on its archived chats.
    const ids = bulkChatIds(picked, pickedProjects, visibleChats);
    const projects = [...pickedProjects];
    if (!ids.length && !projects.length) return;
    const run = () => {
      const snapshot = action === 'delete' ? null
        : snapshotBulkChange(action, ids, useChatStore.getState().conversations);
      applyBulkChatAction({ action, ids }, api);
      if (action === 'delete') for (const projectId of projects) useProjectStore.getState().deleteProject(projectId);
      else if (snapshot) offerBulkUndo(snapshot);
      stopSelecting();
    };
    if (action === 'delete') {
      const chatsPart = `${ids.length} chat${ids.length === 1 ? '' : 's'}`;
      const projectsPart = projects.length ? ` and ${projects.length} project${projects.length === 1 ? '' : 's'}` : '';
      const docsNote = projects.length ? ' Documents kept in the projects are deleted too.' : '';
      setAlertState(showAlert('Delete selected items?', `${chatsPart}${projectsPart} will be deleted.${docsNote}`, [
        { text: 'Cancel', style: 'cancel', onPress: () => setAlertState(hideAlert()) },
        { text: 'Delete', style: 'destructive', onPress: () => { setAlertState(hideAlert()); run(); } },
      ]));
    }
    else run();
  };
  const count = picked.size + pickedProjects.size;
  return { selecting, picked, pickedProjects, count, togglePick, togglePickProject, startSelecting, startSelectingProject, stopSelecting, runBulk };
}
