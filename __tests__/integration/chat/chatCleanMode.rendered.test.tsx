/**
 * S2-03 clean chat: one active-work indicator, no automatic GPU/NPU benchmark prompt in normal mode.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
}));

it('shows only the live work panel while a run is active, not a second timing line', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { View } = require('react-native');
  const { useChatStore } = require('../../../src/stores/chatStore');
  const { useAppStore } = require('../../../src/stores/appStore');
  const live = require('../../../src/services/progress/liveProgress');
  const { ReplyEta } = require('../../../src/components/ReplyEta');
  const { LiveProgressPanel } = require('../../../src/components/LiveProgressPanel');

  useAppStore.getState().updateSettings({ showGenerationDetails: false });
  useChatStore.setState({
    isStreaming: true, isThinking: false, activeConversationId: 'clean-chat', streamingForConversationId: 'clean-chat',
    streamingMessage: '', streamingReasoningContent: '',
  });
  live.beginRun('clean-chat', 'Reading your message');
  const view = rtl.render(React.createElement(View, null,
    React.createElement(ReplyEta),
    React.createElement(LiveProgressPanel, { runKey: 'clean-chat' }),
  ));
  expect(view.queryByTestId('reply-eta')).toBeNull();
  expect(view.getByTestId('live-progress')).toBeTruthy();
  expect(view.getByTestId('live-progress-status-label')).toBeTruthy();

  rtl.act(() => {
    live.endRun('clean-chat');
    useChatStore.setState({ isStreaming: false, isThinking: false, streamingForConversationId: null });
  });
  expect(view.queryByTestId('live-progress')).toBeNull();
});

it('keeps the automatic CPU/GPU/NPU speed test prompt out of normal chat and shows it only with AI usage details', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { useAppStore } = require('../../../src/stores/appStore');
  const { useChatStore } = require('../../../src/stores/chatStore');
  const { useNudges } = require('../../../src/atlasTools/nudges');
  const { useSpeedStats, useTuned, useSlowHint } = require('../../../src/atlasTools/speed');
  const { SlowReplyHint } = require('../../../src/components/SlowReplyHint');

  useAppStore.setState({
    downloadedModels: [{ id: 'llm', name: 'Test Model', engine: 'llama', filePath: '/m.gguf', fileSize: 1, quantization: 'Q4_K_M', downloadedAt: '' }],
    activeModelId: 'llm',
  });
  useAppStore.getState().updateSettings({ showGenerationDetails: false });
  useTuned.setState({ at: {} });
  useSlowHint.setState({ off: {} });
  useSpeedStats.setState({ byModel: { llm: { decode: 9, prefill: 0, outLen: 100, samples: 1 } } });
  useNudges.setState({ speedTips: true });
  useChatStore.setState({ isStreaming: false, isThinking: false });

  const view = rtl.render(React.createElement(SlowReplyHint));
  expect(view.queryByTestId('first-test-hint')).toBeNull();

  rtl.act(() => { useAppStore.getState().updateSettings({ showGenerationDetails: true }); });
  expect(view.getByTestId('first-test-hint')).toBeTruthy();
  rtl.act(() => { useAppStore.getState().updateSettings({ showGenerationDetails: false }); });
});
