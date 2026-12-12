import { archiveVisibleFolder } from '../../../src/chats/archiveFolder';
import { useChatStore } from '../../../src/stores/chatStore';
import type { Conversation } from '../../../src/types';

const chat = (id: string, projectId?: string, isArchived = false) =>
  ({ id, title: id, projectId, isArchived, messages: [], createdAt: '', updatedAt: '' }) as unknown as Conversation;

it('archives only the visible chats in the chosen folder', () => {
  const visible = [chat('a', 'p1'), chat('b', 'p1', true), chat('c', 'p2'), chat('d')];
  useChatStore.setState({ conversations: visible });
  archiveVisibleFolder(visible, 'p1');
  const archived = useChatStore.getState().conversations.filter(c => c.isArchived).map(c => c.id).sort();
  expect(archived).toEqual(['a', 'b']);
  expect(useChatStore.getState().conversations.find(c => c.id === 'c')?.isArchived).toBeFalsy();
});
