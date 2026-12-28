/**
 * Undo for chat changes: deleting a message, and resending an edit. Runs against the real chat store; only the Alert (the device
 * prompt) is replaced, so the test presses Delete and Undo the way the person would.
 */
import { Alert } from 'react-native';
import { useChatStore } from '../../../src/stores/chatStore';
import { deleteMessageWithUndo, editAndResendWithUndo } from '../../../src/screens/ChatScreen/chatUndoActions';
import { clearChatUndo, undoableChatEdit, undoChatEditNow } from '../../../src/services/undo/chatUndo';

const convMessages = (id: string) => useChatStore.getState().conversations.find((c) => c.id === id)!.messages.map((m) => m.content);

describe('chat undo', () => {
  let convId: string;
  beforeEach(() => {
    clearChatUndo();
    convId = useChatStore.getState().createConversation('model-x', 'Test');
    useChatStore.getState().addMessage(convId, { role: 'user', content: 'first' });
    useChatStore.getState().addMessage(convId, { role: 'assistant', content: 'reply one' });
    useChatStore.getState().addMessage(convId, { role: 'user', content: 'second' });
    useChatStore.getState().addMessage(convId, { role: 'assistant', content: 'reply two' });
  });
  afterEach(() => { jest.restoreAllMocks(); });

  it('Undo after deleting a message puts it back where it was', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
      buttons?.find((b) => b.text === 'Delete')?.onPress?.();
    });
    const message = useChatStore.getState().conversations[0].messages[1];
    deleteMessageWithUndo(convId, message, () => useChatStore.getState().deleteMessage(convId, message.id));
    expect(convMessages(convId)).toEqual(['first', 'second', 'reply two']);

    const confirmed = alert.mock.calls.at(-1)![2]!;
    confirmed.find((b) => b.text === 'Undo')?.onPress?.();

    expect(convMessages(convId)).toEqual(['first', 'reply one', 'second', 'reply two']);
  });

  it('Undo after resending an edit restores the old text and replies and drops the new reply, without a modal', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const message = useChatStore.getState().conversations[0].messages[0];
    await editAndResendWithUndo({
      chatId: convId,
      message,
      doEdit: async () => {
        useChatStore.getState().updateMessageContent(convId, message.id, 'first, edited');
        useChatStore.getState().deleteMessagesAfter(convId, message.id);
        useChatStore.getState().addMessage(convId, { role: 'assistant', content: 'new reply' });
        return true;
      },
    });
    expect(convMessages(convId)).toEqual(['first, edited', 'new reply']);
    expect(alert).not.toHaveBeenCalled();
    expect(undoableChatEdit()).toBe(true);
    expect(undoChatEditNow()).toBe(true);

    expect(convMessages(convId)).toEqual(['first', 'reply one', 'second', 'reply two']);
  });
});
