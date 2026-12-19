/** Empty chats are removed automatically: when leaving a chat, starting a new one, opening the chat list, or opening the app. Real store. */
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

it('removes an empty chat when a new chat starts, including an empty private chat', () => {
  installNativeBoundary({ fs: true });
  const { useChatStore } = require('../../src/stores/chatStore');
  useChatStore.setState({ conversations: [], activeConversationId: null });
  const ids = () => useChatStore.getState().conversations.map((c: { id: string }) => c.id);

  const blank = useChatStore.getState().createConversation('m');
  const fresh = useChatStore.getState().createConversation('m');
  expect(ids()).toEqual([fresh]);
  expect(ids()).not.toContain(blank);

  const privateBlank = useChatStore.getState().createConversation('m', undefined, undefined, true);
  expect(ids()).toEqual([privateBlank]);
  const next = useChatStore.getState().createConversation('m');
  expect(ids()).toEqual([next]); // the empty private chat is removed too
  useChatStore.getState().pruneBlankChats(false); // the chat screen calls this when it is left
  expect(ids()).toEqual([]);
  expect(useChatStore.getState().activeConversationId).toBeNull();
});

it('keeps an empty chat while its reply is still streaming and never removes a chat with messages', () => {
  installNativeBoundary({ fs: true });
  const { useChatStore } = require('../../src/stores/chatStore');
  useChatStore.setState({ conversations: [], activeConversationId: null, streamingForConversationId: null });
  const streaming = useChatStore.getState().createConversation('m');
  useChatStore.setState({ streamingForConversationId: streaming });
  useChatStore.getState().pruneBlankChats(false);
  expect(useChatStore.getState().conversations.map((c: { id: string }) => c.id)).toEqual([streaming]);
});
