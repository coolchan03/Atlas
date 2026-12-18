/** A chat left empty is removed when the person moves to another chat (device feedback row 29). Real store. */
import { installNativeBoundary } from '../harness/nativeBoundary';

it('removes an empty unfiled chat when the person moves to another chat, and keeps chats with messages and the chat being opened', () => {
  installNativeBoundary({ fs: true });
  const { useChatStore } = require('../../src/stores/chatStore');
  useChatStore.setState({ conversations: [], activeConversationId: null });
  const ids = () => useChatStore.getState().conversations.map((c: { id: string }) => c.id);

  const withText = useChatStore.getState().createConversation('m');
  useChatStore.setState((s: any) => ({ conversations: s.conversations.map((c: any) => (c.id === withText ? { ...c, messages: [{ id: 'x', role: 'user', content: 'hi', createdAt: new Date().toISOString() }] } : c)) }));
  const blank = useChatStore.getState().createConversation('m');
  expect(ids()).toEqual(expect.arrayContaining([withText, blank]));

  useChatStore.getState().setActiveConversation(withText); // leaving the blank chat removes it
  expect(ids()).not.toContain(blank);
  expect(ids()).toContain(withText);
});
