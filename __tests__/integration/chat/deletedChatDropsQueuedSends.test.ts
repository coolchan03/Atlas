/**
 * Deleting a chat removes the messages still waiting to be sent in it. Other chats' queued messages stay.
 * Uses the real chat store, queue store and delete path; only device storage is the test harness's.
 */
import { useChatStore } from '../../../src/stores/chatStore';
import { useOfflineSendQueue } from '../../../src/services/chat/offlineSendQueue';
import { deleteChatWithUndo } from '../../../src/chats/undoDelete';

beforeEach(() => {
  useOfflineSendQueue.setState({ items: [] });
  useChatStore.setState({
    conversations: [
      { id: 'chat-a', title: 'A', messages: [], createdAt: 1, updatedAt: 1 } as any,
      { id: 'chat-b', title: 'B', messages: [], createdAt: 1, updatedAt: 1 } as any,
    ],
    activeConversationId: null,
  });
});

it('deleting a chat drops its queued sends and keeps the other chat queued', () => {
  useOfflineSendQueue.getState().add('chat-a', 'waiting in A');
  useOfflineSendQueue.getState().add('chat-b', 'waiting in B');

  deleteChatWithUndo('chat-a');

  expect(useChatStore.getState().conversations.map((c) => c.id)).toEqual(['chat-b']);
  expect(useOfflineSendQueue.getState().items.map((i) => i.text)).toEqual(['waiting in B']);
});
