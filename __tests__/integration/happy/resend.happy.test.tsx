/**
 * HAPPY-PATH (UI integration, HEAVY entry point) — resend/regenerate: after a reply, the user long-presses
 * the assistant bubble and taps Retry; the REAL regenerate path produces a fresh answer that renders.
 *
 * Real ChatScreen + real gesture (long-press → action-retry) + real regenerateResponseFn + real engine;
 * only native leaves faked. Covers llama.cpp and LiteRT (regenerate is engine-agnostic; metal = llama-iOS,
 * proven by the first-message parity test).
 */
import { setupChatScreen } from '../../harness/chatHarness';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: () => {}, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => require('../../harness/chatHarness').routeHolder,
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));

describe('happy — resend/regenerate (heavy entry point)', () => {
  // Retry is reached through the action menu, which opens BOTH via long-press AND the 3-dots '•••' button.
  it.each(['longpress', 'dots'] as const)('llama.cpp: Retry (menu via %s) produces a fresh answer', async (via) => {
    const h = await setupChatScreen({ engine: 'llama' });
    h.render();
    await h.send('tell me a fact', { text: 'Honey never spoils.' });
    await h.rtl.waitFor(() => { expect(h.view!.queryByText(/Honey never spoils\./)).not.toBeNull(); });

    await h.regenerateLast({ text: 'Octopuses have three hearts.' }, via);
    await h.rtl.waitFor(() => { expect(h.view!.queryByText(/Octopuses have three hearts\./)).not.toBeNull(); });
  });

  it('resend while the reply is still reading stops the old reply and answers once', async () => {
    const h = await setupChatScreen({ engine: 'llama' });
    h.render();
    const snap = () => h.useChatStore.getState().conversations.find((c: { id: string }) => c.id === h.conversationId)?.messages
      .map((m: { role: string; content: unknown }) => `${m.role}:${String(m.content).slice(0, 40)}`) ?? [];
    h.boundary.llama!.scriptCompletion({ text: 'Honey never spoils.', holdBeforeStream: true });
    const view = h.view!;
    const input = await h.rtl.waitFor(() => view.getByTestId('chat-input'));
    await h.rtl.act(async () => { (input as unknown as { props: { onChangeText: (t: string) => void } }).props.onChangeText('tell me a fact'); });
    await h.rtl.waitFor(() => view.getByTestId('send-button'));
    type PressNode = { props?: Record<string, unknown>; parent?: PressNode | null } | null;
    let node: PressNode = view.getByTestId('send-button') as unknown as PressNode;
    for (let d = 0; node && d < 12; d++) {
      const op = node.props?.onPress;
      if (typeof op === 'function') { (op as () => void)(); break; }
      node = node.parent ?? null;
    }
    await h.rtl.waitFor(() => { expect(h.boundary.llama!.calls.completion.length).toBe(1); });
    // Resend while the first completion is still held before its first token (the "Reading..." state).
    await h.openActionMenu('user', 'longpress');
    await h.rtl.act(async () => {
      h.rtl.fireEvent.press(view.getByTestId('action-retry'));
      h.boundary.llama!.scriptCompletion({ text: 'Octopuses have three hearts.' });
    });
    await h.rtl.waitFor(() => { expect(view.queryByText(/Octopuses have three hearts\./)).not.toBeNull(); });
    await new Promise((r) => setTimeout(r, 50));
    expect(h.boundary.llama!.calls.completion.length).toBe(2);
    expect(snap()).toEqual(['user:tell me a fact', 'assistant:Octopuses have three hearts.']);
  });

  it('a double tap on Retry answers once, not twice', async () => {
    const h = await setupChatScreen({ engine: 'llama' });
    h.render();
    await h.send('tell me a fact', { text: 'Honey never spoils.' });
    await h.rtl.waitFor(() => { expect(h.view!.queryByText(/Honey never spoils\./)).not.toBeNull(); });
    h.boundary.llama!.scriptCompletion({ text: 'Octopuses have three hearts.' });
    await h.openActionMenu('assistant', 'longpress');
    await h.rtl.act(async () => {
      h.rtl.fireEvent.press(h.view!.getByTestId('action-retry'));
      h.rtl.fireEvent.press(h.view!.getByTestId('action-retry'));
    });
    await h.rtl.waitFor(() => { expect(h.view!.queryByText(/Octopuses have three hearts\./)).not.toBeNull(); });
    await new Promise((r) => setTimeout(r, 50));
    const replies = h.useChatStore.getState().conversations.find((c: { id: string }) => c.id === h.conversationId)?.messages.filter((m: { role: string }) => m.role === 'assistant') ?? [];
    expect(replies).toHaveLength(1);
    expect(h.boundary.llama!.calls.completion.length).toBe(2);
  });

  it.each(['longpress', 'dots'] as const)('LiteRT: Retry (menu via %s) produces a fresh answer', async (via) => {
    const h = await setupChatScreen({ engine: 'litert' });
    h.render();
    await h.send('tell me a fact', { content: 'Honey never spoils.' });
    await h.rtl.waitFor(() => { expect(h.view!.queryByText(/Honey never spoils\./)).not.toBeNull(); });

    await h.regenerateLast({ content: 'Octopuses have three hearts.' }, via);
    await h.rtl.waitFor(() => { expect(h.view!.queryByText(/Octopuses have three hearts\./)).not.toBeNull(); });
  });
});
