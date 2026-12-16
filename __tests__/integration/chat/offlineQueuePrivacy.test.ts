import { useOfflineSendQueue } from '../../../src/services/chat/offlineSendQueue';
import { useChatStore } from '../../../src/stores/chatStore';

describe('offline sends respect private and protected chat scope', () => {
  beforeEach(() => {
    useOfflineSendQueue.setState({ items: [] });
    useChatStore.setState({ conversations: [
      { id: 'private-chat', isPrivate: true, messages: [] },
      { id: 'protected-chat', pinVerifier: 'pin', messages: [] },
      { id: 'saved-chat', messages: [] },
    ] } as any);
  });

  it('does not queue private or protected text, but retains sends for ordinary chats', () => {
    expect(useOfflineSendQueue.getState().add('private-chat', 'private text')).toBe(false);
    expect(useOfflineSendQueue.getState().add('protected-chat', 'protected text')).toBe(false);
    expect(useOfflineSendQueue.getState().add('saved-chat', 'ordinary text')).toBe(true);
    expect(useOfflineSendQueue.getState().items.map((item) => item.conversationId)).toEqual(['saved-chat']);
  });

  it('removes queued text when its conversation is deleted', () => {
    useOfflineSendQueue.getState().add('saved-chat', 'ordinary text');
    useChatStore.getState().deleteConversation('saved-chat');
    expect(useOfflineSendQueue.getState().items).toEqual([]);
  });
});
