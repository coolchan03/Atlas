/**
 * Agent mode asks for the task: an empty agent chat on Android says "What should Shelly do?", the message box says
 * "Tell Shelly what to do…", and tapping an example task fills the box without sending anything. Real ChatScreen and
 * real stores; only the native model leaf is faked.
 */
import { setupChatScreen } from '../../harness/chatHarness';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: () => {}, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => require('../../harness/chatHarness').routeHolder,
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));

describe('Agent mode asks for the task', () => {
  it('shows a task prompt and example tasks in an empty agent chat, and a tap fills the box without sending', async () => {
    const h = await setupChatScreen({ engine: 'litert' });
    const { startAgentChat } = require('../../../src/chats/startAgentChat');
    const { useChatStore } = require('../../../src/stores');
    let id: string | null = null;
    h.rtl.act(() => { id = startAgentChat(); });
    expect(id).toBeTruthy();
    require('../../harness/chatHarness').routeHolder.params = { conversationId: id };
    h.render();

    await h.rtl.waitFor(() => { expect(h.view!.queryByText('What should Shelly do?')).not.toBeNull(); });
    expect(h.view!.getByTestId('chat-input').props.placeholder).toBe('Tell Shelly what to do…');
    expect(h.view!.queryByTestId('agent-try-asks')).not.toBeNull();

    const ask = 'Open example.com and click Learn more';
    h.rtl.fireEvent.press(h.view!.getByTestId(`agent-try-ask-${ask}`));
    expect(h.view!.getByTestId('chat-input').props.value).toBe(ask);

    // Nothing was sent: the chat still has no messages.
    const conv = useChatStore.getState().conversations.find((c: { id: string }) => c.id === id);
    expect(conv?.messages.length ?? 0).toBe(0);
  });
});
