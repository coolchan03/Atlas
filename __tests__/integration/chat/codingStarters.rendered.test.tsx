/**
 * A new coding chat says what code can run on this device and offers three example jobs; tapping one fills the message
 * box without sending. Real ChatScreen and stores; only the native model leaf is faked.
 */
import { setupChatScreen } from '../../harness/chatHarness';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: () => {}, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => require('../../harness/chatHarness').routeHolder,
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));

describe('A new coding chat', () => {
  it('states what runs here and fills the box from a starter without sending', async () => {
    const h = await setupChatScreen({ engine: 'litert' });
    const { startCodingChat } = require('../../../src/chats/startCodingChat');
    const { useChatStore } = require('../../../src/stores');
    let id: string | null = null;
    h.rtl.act(() => { id = startCodingChat(); });
    expect(id).toBeTruthy();
    require('../../harness/chatHarness').routeHolder.params = { conversationId: id };
    h.render();

    await h.rtl.waitFor(() => { expect(h.view!.queryByTestId('coding-starters')).not.toBeNull(); });
    expect(h.view!.getByTestId('coding-runs-here').props.children).toMatch(/Runs and tests here: JavaScript, TypeScript/);

    const ask = 'Make a Python script that automates something';
    h.rtl.fireEvent.press(h.view!.getByTestId(`coding-starter-${ask}`));
    expect(h.view!.getByTestId('chat-input').props.value).toBe(ask);
    const conv = useChatStore.getState().conversations.find((c: { id: string }) => c.id === id);
    expect(conv?.messages.length ?? 0).toBe(0);
  });
});
