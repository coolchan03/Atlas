/**
 * "/coder …" in the message box loads the Coder agent into the chat and sends the rest; "/agent off" removes it.
 * Real ChatScreen and stores; only the native model leaf is faked.
 */
import { setupChatScreen } from '../../harness/chatHarness';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: () => {}, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => require('../../harness/chatHarness').routeHolder,
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));

describe('Loading an agent with a slash command', () => {
  it('puts the agent on the chat with its own tools, sends the rest, and can take it off', async () => {
    const h = await setupChatScreen({ engine: 'litert' });
    const { useChatStore } = require('../../../src/stores');
    const holder = require('../../harness/chatHarness').routeHolder;
    let id = '';
    h.rtl.act(() => { id = useChatStore.getState().createConversation('m', 'Chat'); });
    holder.params = { conversationId: id };
    h.render();
    await h.rtl.waitFor(() => { expect(h.view!.queryByTestId('chat-input')).not.toBeNull(); });
    const chat = () => useChatStore.getState().conversations.find((c: { id: string }) => c.id === id);
    h.rtl.act(() => { useChatStore.getState().setConversationTools(chat().id, ['calculator']); });

    const type = async (text: string) => {
      h.rtl.fireEvent.changeText(h.view!.getByTestId('chat-input'), text);
      await h.rtl.waitFor(() => { expect(h.view!.queryByTestId('send-button')).not.toBeNull(); });
      await h.rtl.act(async () => { h.rtl.fireEvent.press(h.view!.getByTestId('send-button')); });
    };

    await type('/coder make a python script');
    await h.rtl.waitFor(() => { expect(chat().messages.some((m: { role: string; content: string }) => m.role === 'user' && m.content === 'make a python script')).toBe(true); });
    expect(chat().agentId).toBe('coder');
    expect(chat().enabledTools).toBeUndefined();

    // A screen's command runs its job here, through that screen's tool.
    await type('/maps pharmacies near me');
    await h.rtl.waitFor(() => { expect(chat().messages.some((m: { role: string; content: string }) => m.role === 'user' && m.content === '/map_places pharmacies near me')).toBe(true); });

    // A screen whose job is the model's own answer words the request for it.
    await type('/translator bonjour');
    await h.rtl.waitFor(() => { expect(chat().messages.some((m: { role: string; content: string }) => m.role === 'user' && m.content.endsWith('translate it into English:\n\nbonjour'))).toBe(true); });

    await type('/agent off');
    await h.rtl.waitFor(() => { expect(chat().agentId).toBeUndefined(); });
  });
});
