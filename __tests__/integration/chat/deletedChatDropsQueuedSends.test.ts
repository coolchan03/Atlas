/**
 * Deleting a chat removes the messages still waiting to be sent in it. Other chats' queued messages stay.
 * Uses the real chat store, queue store and delete path; only device storage is the test harness's.
 */
import { useChatStore, useAppStore } from '../../../src/stores';
import { useOfflineSendQueue } from '../../../src/services/chat/offlineSendQueue';
import { useChatDrafts } from '../../../src/chats/draftStore';
import { deleteChatPermanently, deleteChatWithUndo } from '../../../src/chats/undoDelete';

beforeEach(() => {
  useOfflineSendQueue.setState({ items: [] });
  useChatDrafts.setState({ drafts: {}, savedAt: {} });
  useAppStore.setState({ generatedImages: [], hiddenImages: [] });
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

it('deleting a chat for good clears its draft and generated images too', () => {
  useChatDrafts.getState().setDraft('chat-a', 'unsent draft');
  useChatDrafts.getState().setDraft('chat-b', 'keep me');
  useAppStore.setState({ generatedImages: [
    { id: 'img-a', conversationId: 'chat-a' } as any,
    { id: 'img-b', conversationId: 'chat-b' } as any,
  ] });

  deleteChatPermanently('chat-a');

  expect(useChatDrafts.getState().drafts).toEqual({ 'chat-b': 'keep me' });
  expect(useAppStore.getState().generatedImages.map((i) => i.id)).toEqual(['img-b']);
});
