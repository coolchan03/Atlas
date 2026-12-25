/**
 * Reply timing stays hidden in normal chat: the line above the composer says only Working or Writing. Estimates and
 * elapsed seconds appear only when the advanced AI-usage setting is on.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

it('shows a plain working line by default and timings only with AI usage details on', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { useChatStore } = require('../../../src/stores/chatStore');
  const { useAppStore } = require('../../../src/stores/appStore');
  const { ReplyEta } = require('../../../src/components/ReplyEta');

  useAppStore.getState().updateSettings({ showGenerationDetails: false });
  useChatStore.setState({
    isStreaming: true,
    isThinking: false,
    activeConversationId: 'eta-chat',
    streamingForConversationId: 'eta-chat',
    streamingMessage: '',
    streamingReasoningContent: '',
  });
  const view = rtl.render(React.createElement(ReplyEta));
  // The reply state starts in an effect, so one more render shows the line.
  view.rerender(React.createElement(ReplyEta));
  expect(view.getByTestId('reply-eta')).toHaveTextContent('Working…');
  expect(view.queryByText(/so far/)).toBeNull();
  expect(view.queryByText(/left for a typical answer|first words in about/)).toBeNull();

  rtl.act(() => { useAppStore.getState().updateSettings({ showGenerationDetails: true }); });
  expect(view.getByTestId('reply-eta')).toHaveTextContent(/so far/);

  rtl.act(() => {
    useAppStore.getState().updateSettings({ showGenerationDetails: false });
    useChatStore.setState({ isStreaming: false, isThinking: false, streamingForConversationId: null });
  });
  expect(view.queryByTestId('reply-eta')).toBeNull();
});
