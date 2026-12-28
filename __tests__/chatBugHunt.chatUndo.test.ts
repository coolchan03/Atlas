/**
 * Bug hunt: a refused edit (no model loaded) must not show the "Message changed" Undo alert or touch the chat.
 */
import { Alert } from 'react-native';
import { useChatStore } from '../src/stores/chatStore';
import { handleEditMessageFn } from '../src/screens/ChatScreen/useChatMessageHandlers';
import { editAndResendWithUndo } from '../src/screens/ChatScreen/chatUndoActions';
import { clearChatUndo, undoableChatEdit } from '../src/services/undo/chatUndo';

const contents = (id: string) => useChatStore.getState().conversations.find((c) => c.id === id)!.messages.map((m) => m.content);

describe('chatBugHunt: chat edit undo', () => {
  let convId: string;
  beforeEach(() => {
    clearChatUndo();
    convId = useChatStore.getState().createConversation('model-x', 'Edit undo bug hunt');
    useChatStore.getState().addMessage(convId, { role: 'user', content: 'first' });
    useChatStore.getState().addMessage(convId, { role: 'assistant', content: 'reply' });
  });
  afterEach(() => jest.restoreAllMocks());

  it('does not offer Undo when the edit could not run (no model selected)', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const message = useChatStore.getState().conversations.find((c) => c.id === convId)!.messages[0];
    const genDeps = { setAlertState: jest.fn() } as any;

    await editAndResendWithUndo({
      chatId: convId,
      message,
      doEdit: () => handleEditMessageFn(genDeps, {
        message, newContent: 'edited', activeConversationId: convId, hasActiveModel: false,
        activeConversation: useChatStore.getState().conversations.find((c) => c.id === convId),
        updateMessageContent: useChatStore.getState().updateMessageContent,
        deleteMessagesAfter: useChatStore.getState().deleteMessagesAfter,
        setDebugInfo: jest.fn(),
      }),
    });

    expect(genDeps.setAlertState).toHaveBeenCalledWith(expect.objectContaining({ title: 'No Model Selected' }));
    expect(alert).not.toHaveBeenCalled();
    expect(undoableChatEdit()).toBe(false);
    expect(contents(convId)).toEqual(['first', 'reply']);
  });

  it('does not offer Undo when the editor reports nothing changed', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const message = useChatStore.getState().conversations.find((c) => c.id === convId)!.messages[0];
    await editAndResendWithUndo({ chatId: convId, message, doEdit: async () => false });
    expect(alert).not.toHaveBeenCalled();
    expect(undoableChatEdit()).toBe(false);
    expect(contents(convId)).toEqual(['first', 'reply']);
  });
});
