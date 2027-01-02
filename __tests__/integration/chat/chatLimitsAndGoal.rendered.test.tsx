/**
 * "/draft-only" limits the chat it is typed in, and a chat with a goal shows it above the composer until it is cleared.
 * Real ChatScreen and stores; only the native model leaf is faked.
 */
import { setupChatScreen } from '../../harness/chatHarness';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: () => {}, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => require('../../harness/chatHarness').routeHolder,
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));

describe('Limits and goals on a chat', () => {
  it('drops sending tools after /draft-only and shows the goal until cleared', async () => {
    const h = await setupChatScreen({ engine: 'litert' });
    const { useChatStore, useAppStore } = require('../../../src/stores');
    const { useGoalStore } = require('../../../src/goals/goalStore');
    const { toolsForConversation } = require('../../../src/services/tools/chatTools');
    let id = '';
    h.rtl.act(() => {
      id = useChatStore.getState().createConversation(useAppStore.getState().activeModelId, 'Limits');
      useChatStore.getState().setConversationTools(id, ['calculator', 'browse_open']);
      useGoalStore.getState().run(id, { action: 'set', text: 'Send five proposals' });
    });
    require('../../harness/chatHarness').routeHolder.params = { conversationId: id };
    h.render();
    const chat = () => useChatStore.getState().conversations.find((c: { id: string }) => c.id === id);
    await h.rtl.waitFor(() => { expect(h.view!.getByText('Working on goal: Send five proposals')).toBeTruthy(); });
    expect(toolsForConversation(chat())).toContain('browse_open');

    h.rtl.fireEvent.changeText(h.view!.getByTestId('chat-input'), '/draft-only');
    await h.rtl.waitFor(() => { expect(h.view!.queryByTestId('send-button')).not.toBeNull(); });
    await h.rtl.act(async () => { h.rtl.fireEvent.press(h.view!.getByTestId('send-button')); });
    await h.rtl.waitFor(() => { expect(h.view!.getByText(/nothing gets sent from this chat/)).toBeTruthy(); });
    expect(toolsForConversation(chat())).not.toContain('browse_open');
    expect(toolsForConversation(chat())).toContain('calculator');

    h.rtl.fireEvent.press(h.view!.getByTestId('goal-strip-clear'));
    await h.rtl.waitFor(() => { expect(h.view!.queryByTestId('goal-strip')).toBeNull(); });
  });
});
