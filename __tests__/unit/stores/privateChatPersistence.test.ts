import { useChatStore } from '../../../src/stores/chatStore';

describe('private (incognito) chats are never persisted', () => {
  it('leaves a private conversation out of what is written to storage, and keeps an ordinary one', () => {
    useChatStore.setState({ conversations: [], activeConversationId: null } as any);
    const publicId = useChatStore.getState().createConversation('m', 'Visible');
    // An ordinary chat with something in it: an empty one is removed when the person moves to a private chat (row 29).
    useChatStore.setState((st: any) => ({ conversations: st.conversations.map((c: any) => (c.id === publicId ? { ...c, messages: [{ id: 'm1', role: 'user', content: 'hi', createdAt: new Date().toISOString() }] } : c)) }));
    const privateId = useChatStore.getState().createConversation('m', 'Secret', undefined, true);
    useChatStore.getState().setActiveConversation?.(privateId);
    const options = (useChatStore as any).persist.getOptions();
    const saved = options.partialize(useChatStore.getState());
    expect(saved.conversations.map((c: { id: string }) => c.id)).toEqual([publicId]);
    expect(JSON.stringify(saved)).not.toContain('Secret');
    expect(saved.activeConversationId).toBeNull(); // not pointing at a chat that is not saved
  });
});
