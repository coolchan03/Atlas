/**
 * Going full screen must not delete the blank chat that holds the text being typed.
 * The real chat and draft stores run here, with no device.
 */
import { installNativeBoundary } from '../../harness/nativeBoundary';

beforeEach(() => {
  installNativeBoundary({ fs: true });
  const { useChatStore } = require('../../../src/stores/chatStore');
  const { useChatDrafts } = require('../../../src/chats/draftStore');
  useChatStore.setState({ conversations: [], activeConversationId: null, streamingForConversationId: null });
  useChatDrafts.setState({ drafts: {}, savedAt: {} });
});

it('keeps a blank chat with an unsent draft when another chat starts, and removes it after the draft is cleared', () => {
  const { useChatStore } = require('../../../src/stores/chatStore');
  const { useChatDrafts } = require('../../../src/chats/draftStore');
  const ids = () => useChatStore.getState().conversations.map((c: { id: string }) => c.id);

  const draftChat = useChatStore.getState().createConversation('m', 'New agent chat');
  useChatDrafts.getState().setDraft(draftChat, 'A long message for the editor');

  const other = useChatStore.getState().createConversation('m');
  expect(ids()).toEqual(expect.arrayContaining([draftChat, other]));

  useChatDrafts.getState().setDraft(draftChat, '');
  useChatStore.getState().pruneBlankChats(true);
  expect(ids()).not.toContain(draftChat);
  expect(ids()).toContain(other);
});

it('keeps the blank chat and its draft while the full-screen message editor is open', async () => {
  const { useChatStore } = require('../../../src/stores/chatStore');
  const { useChatDrafts } = require('../../../src/chats/draftStore');
  const { requestCompose, finishCompose, currentCompose } = require('../../../src/services/compose/composeRequest');
  const { navigationRef } = require('../../../src/utils/navigationRef');
  const { shouldDeleteEmptyChatOnLeave } = require('../../../src/screens/ChatScreen/blankChatPolicy');
  const ready = jest.spyOn(navigationRef, 'isReady').mockReturnValue(true);
  const navigate = jest.spyOn(navigationRef, 'navigate').mockImplementation(() => undefined);

  const chatId = useChatStore.getState().createConversation('m', 'New agent chat');
  useChatDrafts.getState().setDraft(chatId, 'Draft');
  const pending = requestCompose({ title: 'Write message', initial: 'Draft' });
  expect(currentCompose()).not.toBeNull();
  expect(shouldDeleteEmptyChatOnLeave({
    hasMessages: false,
    streaming: false,
    waiting: false,
    hasDraft: !!useChatDrafts.getState().drafts[chatId],
    composeOpen: !!currentCompose(),
  })).toBe(false);
  finishCompose({ text: 'Draft, now done', resend: false });
  await expect(pending).resolves.toEqual({ text: 'Draft, now done', resend: false });

  expect(useChatStore.getState().conversations.some((c: { id: string }) => c.id === chatId)).toBe(true);
  expect(useChatDrafts.getState().drafts[chatId]).toBe('Draft');
  ready.mockRestore();
  navigate.mockRestore();
});
