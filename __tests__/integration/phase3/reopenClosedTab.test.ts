/** Reopen last closed tab skips private, protected, deleted and missing chats, and opens the next valid tab. */
jest.mock('../../../src/shell/destinations', () => ({ go: jest.fn(), goTab: jest.fn() }));

import { go } from '../../../src/shell/destinations';
import { useChatStore } from '../../../src/stores/chatStore';
import { useDesktopLayout } from '../../../src/windowsHost/desktopLayout';
import { reopenClosedTab } from '../../../src/windowsHost/workspaceActions';

const base = { title: 'Chat', modelId: 'm', messages: [], createdAt: 1, updatedAt: 1 };

beforeEach(() => {
  (go as jest.Mock).mockClear();
  useDesktopLayout.setState({
    sidebarWidth: 240, inspectorWidth: 300, inspectorDock: 'right', tabs: [], activeTabKey: null,
    closedTabs: [], layouts: [], restoreSession: true, chatFirst: false, toolsOpen: false, split: null, assistantFor: null, splitWidth: 520,
  });
  useChatStore.setState({
    conversations: [
      { ...base, id: 'open' },
      { ...base, id: 'secret', isPrivate: true },
      { ...base, id: 'pinned', pinVerifier: 'hash' },
    ] as never,
  });
});

it('skips private, pinned and deleted chats and reopens the next valid closed tab', () => {
  useDesktopLayout.setState({
    closedTabs: [
      { kind: 'chat', id: 'secret' },
      { kind: 'chat', id: 'pinned' },
      { kind: 'chat', id: 'deleted' },
      { kind: 'chat', id: 'open' },
    ],
  });
  reopenClosedTab();
  expect(useDesktopLayout.getState().tabs).toEqual([{ kind: 'chat', id: 'open' }]);
  expect(useDesktopLayout.getState().activeTabKey).toBe('chat:open');
  expect(useDesktopLayout.getState().closedTabs).toEqual([]);
  expect(go).toHaveBeenCalledWith('Chat', { conversationId: 'open' });
});

it('does nothing when every closed chat is private or gone', () => {
  useDesktopLayout.setState({ closedTabs: [{ kind: 'chat', id: 'secret' }, { kind: 'chat', id: 'gone' }] });
  reopenClosedTab();
  expect(useDesktopLayout.getState().tabs).toEqual([]);
  expect(go).not.toHaveBeenCalled();
});
