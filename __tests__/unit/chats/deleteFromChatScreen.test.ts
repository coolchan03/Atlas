/**
 * Deleting the open chat from the chat screen is recoverable, like deleting from the list: the chat goes to the trash.
 */
import { useChatStore } from '../../../src/stores';
import { useTrash } from '../../../src/trash/trash';
import { executeDeleteConversationFn } from '../../../src/screens/ChatScreen/useChatGenerationActions';
import { resetStores } from '../../utils/testHelpers';

describe('deleting the open chat', () => {
  it('moves the chat to the trash so it can be restored', async () => {
    resetStores();
    const id = useChatStore.getState().createConversation('m1', 'Taxes');
    const deps = {
      activeConversationId: id,
      isStreaming: false,
      clearStreamingMessage: jest.fn(),
      removeImagesByConversationId: () => [],
      deleteConversation: jest.fn(),
      setActiveConversation: jest.fn(),
      navigation: { goBack: jest.fn() },
      setAlertState: jest.fn(),
    } as any;
    await executeDeleteConversationFn(deps);
    expect(useTrash.getState().items.some(i => i.kind === 'chat' && i.originalId === id)).toBe(true);
    expect(useChatStore.getState().conversations.some(c => c.id === id)).toBe(false);
    expect(deps.navigation.goBack).toHaveBeenCalled();
  });
});
