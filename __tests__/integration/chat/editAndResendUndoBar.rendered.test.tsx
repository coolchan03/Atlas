/** Editing a message and resending shows the Undo bar, not a "Message changed" modal, and Undo restores the old turn. */
import { Alert } from 'react-native';
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

it('shows a non-blocking Undo bar after edit-and-resend and removes the regenerated reply on Undo', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { useChatStore } = require('../../../src/stores/chatStore');
  const { UndoBar } = require('../../../src/chats/UndoBar');
  const { editAndResendWithUndo } = require('../../../src/screens/ChatScreen/chatUndoActions');
  const { clearChatUndo } = require('../../../src/services/undo/chatUndo');
  clearChatUndo();
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);

  const convId = useChatStore.getState().createConversation('model-x', 'Edit test');
  useChatStore.getState().addMessage(convId, { role: 'user', content: 'old question' });
  useChatStore.getState().addMessage(convId, { role: 'assistant', content: 'old reply' });
  const message = useChatStore.getState().conversations.find((c: { id: string }) => c.id === convId).messages[0];
  const view = rtl.render(React.createElement(UndoBar));
  expect(view.queryByTestId('undo-edit-bar')).toBeNull();

  await rtl.act(async () => {
    await editAndResendWithUndo({
      chatId: convId,
      message,
      doEdit: async () => {
        useChatStore.getState().updateMessageContent(convId, message.id, 'new question');
        useChatStore.getState().deleteMessagesAfter(convId, message.id);
        useChatStore.getState().addMessage(convId, { role: 'assistant', content: 'new reply' });
        return true;
      },
    });
  });

  expect(alert).not.toHaveBeenCalled();
  expect(view.getByText('Message edited')).toBeTruthy();
  const edited = useChatStore.getState().conversations.find((c: { id: string }) => c.id === convId).messages.map((m: { content: string }) => m.content);
  expect(edited).toEqual(['new question', 'new reply']);

  rtl.fireEvent.press(view.getByTestId('undo-edit'));
  const restored = useChatStore.getState().conversations.find((c: { id: string }) => c.id === convId).messages.map((m: { content: string }) => m.content);
  expect(restored).toEqual(['old question', 'old reply']);
  expect(view.queryByTestId('undo-edit-bar')).toBeNull();
  alert.mockRestore();
  clearChatUndo();
});
