/**
 * "debate if …" typed in a chat runs the Round table there, shows the turns and verdict in the chat, and saves the
 * session where the Roundtable screen lists it. Real ChatScreen, engine and stores; only the native model is faked.
 */
import { setupChatScreen } from '../../harness/chatHarness';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: () => {}, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => require('../../harness/chatHarness').routeHolder,
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));

describe('Running a round table from the chat', () => {
  it('debates the question and reports the verdict in the chat', async () => {
    const h = await setupChatScreen({ engine: 'litert' });
    const { useChatStore, useAppStore } = require('../../../src/stores');
    const { useRoundtables } = require('../../../src/roundtable/store');
    let id = '';
    h.rtl.act(() => { id = useChatStore.getState().createConversation(useAppStore.getState().activeModelId, 'Pricing'); });
    require('../../harness/chatHarness').routeHolder.params = { conversationId: id };
    h.boundary.litert.scriptTurns([
      ...Array.from({ length: 8 }, (_, i) => ({ content: `Argument number ${i + 1}.` })),
      { content: 'So far: both sides have made four points.' }, // the engine's own summary of older turns
      { content: 'Verdict: Pro. The price evidence held up.' },
    ]);
    h.render();

    const input = await h.rtl.waitFor(() => h.view!.getByTestId('chat-input'));
    h.rtl.fireEvent.changeText(input, 'debate if we should increase prices for Q2 of this year');
    await h.rtl.waitFor(() => { expect(h.view!.queryByTestId('send-button')).not.toBeNull(); });
    await h.rtl.act(async () => { h.rtl.fireEvent.press(h.view!.getByTestId('send-button')); });

    await h.rtl.waitFor(() => { expect(h.view!.queryAllByText(/Verdict: Pro\. The price evidence held up\./).length).toBeGreaterThan(0); }, { timeout: 10000 });
    const saved = useRoundtables.getState().sessions[0];
    expect(saved.topic).toBe('if we should increase prices for Q2 of this year');
    expect(saved.formatId).toBe('debate');
  });
});
