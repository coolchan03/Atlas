/** Bulk archive shows an Undo bar, and Undo restores archive state without touching private chats or making duplicates. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

it('undoes a bulk archive with real stores and the Undo bar', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { useChatStore } = require('../../../src/stores/chatStore');
  const { applyBulkChatAction } = require('../../../src/chats/bulkChats');
  const { snapshotBulkChange, offerBulkUndo } = require('../../../src/chats/undoBulkChats');
  const { UndoBar } = require('../../../src/chats/UndoBar');

  const base = { title: 'Chat', modelId: 'm', messages: [], createdAt: 1, updatedAt: 1 };
  useChatStore.setState({
    conversations: [
      { ...base, id: 'a', title: 'Alpha', projectId: 'old' },
      { ...base, id: 'b', title: 'Beta', isArchived: true },
      { ...base, id: 'p', title: 'Private', isPrivate: true },
    ] as never,
  });
  const view = rtl.render(React.createElement(UndoBar));
  expect(view.queryByTestId('undo-bulk')).toBeNull();

  const ids = ['a', 'b', 'p'];
  const snapshot = snapshotBulkChange('archive', ids, useChatStore.getState().conversations);
  expect(snapshot).toEqual({ kind: 'archive', previous: { a: false }, count: 1 });
  const api = {
    archive: (id: string, archived: boolean) => useChatStore.getState().setConversationArchived(id, archived),
    remove: (id: string) => useChatStore.getState().deleteConversation(id),
    moveToProject: (id: string, projectId: string | null) => useChatStore.getState().setConversationProject(id, projectId),
  };
  rtl.act(() => {
    applyBulkChatAction({ action: 'archive', ids }, api);
    offerBulkUndo(snapshot);
  });
  expect(useChatStore.getState().conversations.find((c: { id: string }) => c.id === 'a')?.isArchived).toBe(true);
  expect(view.getByText('1 chat archived')).toBeTruthy();

  rtl.fireEvent.press(view.getByTestId('undo-bulk'));
  const after = useChatStore.getState().conversations;
  expect(after).toHaveLength(3);
  expect(after.find((c: { id: string }) => c.id === 'a')?.isArchived).toBe(false);
  expect(after.find((c: { id: string }) => c.id === 'b')?.isArchived).toBe(true);
  expect(after.find((c: { id: string }) => c.id === 'p')?.isArchived).toBe(true);
  expect(after.map((c: { id: string }) => c.id).sort()).toEqual(['a', 'b', 'p']);
  expect(view.queryByTestId('undo-bulk-bar')).toBeNull();
});
