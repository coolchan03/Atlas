/**
 * A coding chat with written files can send them to a review team, and the team's answer can be sent back to the same
 * coding chat's message box. Real ChatScreen and stores; only the native model leaf is faked.
 */
import { setupChatScreen } from '../../harness/chatHarness';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: () => {}, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} }),
  useRoute: () => require('../../harness/chatHarness').routeHolder,
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));

describe('Code review by a team', () => {
  it('puts the files in the team chat box and the fix list back in the coding chat box', async () => {
    const h = await setupChatScreen({ engine: 'litert' });
    const { startCodingChat } = require('../../../src/chats/startCodingChat');
    const { useChatStore } = require('../../../src/stores');
    const { useCodingRunMeasure } = require('../../../src/coding/codingRunMeasure');
    const { useReviewHandoff } = require('../../../src/coding/codeReviewHandoff');
    const holder = require('../../harness/chatHarness').routeHolder;
    let coding = '';
    h.rtl.act(() => {
      coding = startCodingChat();
      useCodingRunMeasure.setState({ last: { files: [{ path: 'Sites/a/app.js', content: 'const total = 1;' }] } });
    });
    holder.params = { conversationId: coding };
    h.render();

    await h.rtl.waitFor(() => { expect(h.view!.queryByTestId('coding-review-team')).not.toBeNull(); });
    h.rtl.act(() => { h.rtl.fireEvent.press(h.view!.getByTestId('coding-review-team')); });
    const review = Object.keys(useReviewHandoff.getState().origin)[0];
    h.rtl.act(() => { useChatStore.getState().setActiveConversation(review); });
    holder.params = { conversationId: review };
    h.view!.unmount();
    h.render();
    await h.rtl.waitFor(() => { expect(h.view!.getByTestId('chat-input').props.value).toContain('const total = 1;'); });

    h.rtl.act(() => { useChatStore.getState().addMessage(review, { role: 'assistant', content: '1. app.js: name the constant.' }); });
    await h.rtl.waitFor(() => { expect(h.view!.queryByTestId('send-fixes-to-coder')).not.toBeNull(); });
    h.rtl.act(() => { h.rtl.fireEvent.press(h.view!.getByTestId('send-fixes-to-coder')); });
    h.rtl.act(() => { useChatStore.getState().setActiveConversation(coding); });
    holder.params = { conversationId: coding };
    h.view!.unmount();
    h.render();
    await h.rtl.waitFor(() => { expect(h.view!.getByTestId('chat-input').props.value).toContain('name the constant'); });
  });
});
