/**
 * Phase 1 failure paths (real ChatScreen + real engine pipeline, native leaves faked):
 * a double tap on Send makes one request, and a reply that finishes after the person opens
 * another chat stays in the chat where the turn started.
 */
import { setupChatScreen } from '../../harness/chatHarness';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: () => {}, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => require('../../harness/chatHarness').routeHolder,
  useFocusEffect: () => {}, useIsFocused: () => true,
}));

type PressNode = { props?: Record<string, unknown>; parent?: PressNode | null } | null;

function pressSend(h: Awaited<ReturnType<typeof setupChatScreen>>): void {
  const view = h.view!;
  let node: PressNode = view.getByTestId('send-button') as unknown as PressNode;
  for (let depth = 0; node && depth < 12; depth += 1) {
    if (typeof node.props?.onPress === 'function') { (node.props.onPress as () => void)(); return; }
    node = node.parent ?? null;
  }
  h.rtl.fireEvent.press(view.getByTestId('send-button'));
}

describe('phase 1 interruption and origin binding', () => {
  it('double-tap Send sends one logical request', async () => {
    const h = await setupChatScreen({ engine: 'llama' });
    h.render();
    const view = h.view!;
    const input = await h.rtl.waitFor(() => view.getByTestId('chat-input'));
    h.boundary.llama!.scriptCompletion({ text: 'Honey never spoils.' });
    await h.rtl.act(async () => {
      (input as unknown as { props: { onChangeText: (t: string) => void } }).props.onChangeText('tell me a fact');
    });
    await h.rtl.waitFor(() => view.getByTestId('send-button'));
    await h.rtl.act(async () => { pressSend(h); pressSend(h); });
    await h.rtl.waitFor(() => { expect(view.queryByText(/Honey never spoils\./)).not.toBeNull(); }, { timeout: 6000 });
    await h.settle(150);
    const conversations = h.useChatStore.getState().conversations as { id: string; messages: { role: string; content: string }[] }[];
    expect(conversations).toHaveLength(1);
    expect(conversations[0].messages.filter((m) => m.role === 'user')).toHaveLength(1);
    expect(conversations[0].messages.filter((m) => m.role === 'assistant')).toHaveLength(1);
    expect(h.boundary.llama!.calls.completion.length).toBe(1);
  }, 30000);

  it('keeps a streamed reply in the chat where the turn started after another chat is opened', async () => {
    const h = await setupChatScreen({ engine: 'llama' });
    h.render();
    const view = h.view!;

    await h.send('first question', { text: 'First answer.' });
    await h.rtl.waitFor(() => { expect(view.queryByText(/First answer\./)).not.toBeNull(); }, { timeout: 6000 });
    const origin = h.conversationId;
    expect(origin).toBeTruthy();

    // Start a turn that stays in flight after its first words stream.
    h.boundary.llama!.scriptCompletion({ text: 'Bound to the origin chat only.', pauseAfter: 'Bound to the' });
    await h.tapSend('second question');
    await h.rtl.waitFor(() => { expect(view.queryByTestId('stop-button')).not.toBeNull(); }, { timeout: 4000 });

    // Open another saved chat while the reply is still streaming.
    h.rtl.act(() => {
      h.useChatStore.setState((state: { conversations: unknown[] }) => ({
        conversations: [...state.conversations, {
          id: 'other-chat', title: 'Other chat', messages: [], modelId: 'm',
          createdAt: '2026-12-27T00:00:00.000Z', updatedAt: '2026-12-27T00:00:00.000Z',
        }],
      }));
      h.useChatStore.getState().setActiveConversation('other-chat');
    });
    await h.rtl.waitFor(() => { expect(h.useChatStore.getState().activeConversationId).toBe('other-chat'); });

    await h.rtl.act(async () => { h.boundary.llama!.releaseStream(); });
    await h.rtl.waitFor(() => {
      const chat = h.useChatStore.getState().conversations.find((c: { id: string }) => c.id === origin);
      expect(chat?.messages.some((m: { role: string; content: string }) =>
        m.role === 'assistant' && /Bound to the origin chat only\./.test(String(m.content)))).toBe(true);
    }, { timeout: 6000 });

    const other = h.useChatStore.getState().conversations.find((c: { id: string }) => c.id === 'other-chat');
    expect(other?.messages ?? []).toEqual([]);

    h.rtl.act(() => { h.useChatStore.getState().setActiveConversation(origin); });
    await h.rtl.waitFor(() => {
      expect(view.queryByText(/Bound to the origin chat only\./)).not.toBeNull();
      expect(view.queryByTestId('stop-button')).toBeNull();
    }, { timeout: 4000 });
  }, 30000);
});
