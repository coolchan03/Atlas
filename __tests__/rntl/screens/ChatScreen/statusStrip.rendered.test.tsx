/** CHAT-02: one compact status line above the composer with real stages, Pause/Resume and details on request. */
import { installNativeBoundary, requireRTL } from '../../../harness/nativeBoundary';

function setup() {
  installNativeBoundary({ fs: true });
  const { useReplyControl } = require('../../../../src/workcenter/replyControl');
  const { useLiveProgress } = require('../../../../src/services/progress/liveProgress');
  useReplyControl.setState({ paused: {} });
  useLiveProgress.setState({ runs: {} });
}

describe('ChatStatusStrip (compact status above composer)', () => {
  beforeEach(() => { setup(); });

  it('shows one compact line with the real stage and Pause/Resume on the same line', () => {
    const { render, fireEvent } = requireRTL();
    const React = require('react');
    const { Text } = require('react-native');
    const { ChatStatusStrip } = require('../../../../src/screens/ChatScreen/StatusStrip');
    const { isReplyPaused } = require('../../../../src/workcenter/replyControl');

    const view = render(React.createElement(ChatStatusStrip, {
      chatId: 'chat-1', generating: true, streaming: true, streamingChars: 12,
      details: React.createElement(Text, { testID: 'detail-body' }, 'detail body'),
    }));
    expect(view.getByTestId('chat-status-text')).toHaveTextContent('Generating');
    expect(view.getByTestId('chat-status-strip')).toBeTruthy();
    expect(view.queryByTestId('chat-status-details')).toBeNull();
    const stripRow = view.getByTestId('chat-status-row');
    expect(stripRow.props.style).toMatchObject({ minHeight: 48 });
    expect(view.getByTestId('reply-pause')).toBeTruthy();

    // Rapid pause/resume/pause keeps one logical state and one strip.
    fireEvent.press(view.getByTestId('reply-pause'));
    expect(isReplyPaused('chat-1')).toBe(true);
    expect(view.getByTestId('chat-status-text')).toHaveTextContent('Paused');
    expect(view.getByTestId('reply-resume')).toBeTruthy();
    fireEvent.press(view.getByTestId('reply-resume'));
    expect(isReplyPaused('chat-1')).toBe(false);
    expect(view.getByTestId('reply-pause')).toBeTruthy();
    fireEvent.press(view.getByTestId('reply-pause'));
    expect(isReplyPaused('chat-1')).toBe(true);
    expect(view.getAllByTestId('chat-status-strip')).toHaveLength(1);
    expect(view.getAllByTestId('chat-status-text')).toHaveLength(1);
  });

  it('opens details only on request and keeps one live region for screen readers', () => {
    const { render, fireEvent } = requireRTL();
    const React = require('react');
    const { Text } = require('react-native');
    const { ChatStatusStrip } = require('../../../../src/screens/ChatScreen/StatusStrip');

    const view = render(React.createElement(ChatStatusStrip, {
      chatId: 'chat-1', generating: true, streaming: true, streamingChars: 5,
      details: React.createElement(Text, { testID: 'detail-body' }, 'detail body'),
    }));
    const live = view.UNSAFE_root.findAll((node: any) => typeof node.type === 'string' && node.props?.accessibilityLiveRegion === 'polite');
    expect(live).toHaveLength(1);
    expect(view.getByTestId('chat-status-text').props.accessibilityLiveRegion).toBe('polite');
    expect(view.queryByTestId('detail-body')).toBeNull();
    fireEvent.press(view.getByTestId('chat-status-details-toggle'));
    expect(view.getByTestId('chat-status-details')).toBeTruthy();
    expect(view.getByTestId('detail-body')).toBeTruthy();
    expect(view.getByTestId('chat-status-details-toggle').props.accessibilityState).toEqual({ expanded: true });
    fireEvent.press(view.getByTestId('chat-status-details-toggle'));
    expect(view.queryByTestId('detail-body')).toBeNull();
  });

  it('hides Pause when it does not apply (image, research, loading, live tool steps)', () => {
    const { render } = requireRTL();
    const React = require('react');
    const { ChatStatusStrip } = require('../../../../src/screens/ChatScreen/StatusStrip');
    const { useLiveProgress } = require('../../../../src/services/progress/liveProgress');

    const image = render(React.createElement(ChatStatusStrip, {
      chatId: 'chat-1', imageGenerating: true, imageStatus: 'Enhancing prompt with AI…',
    }));
    expect(image.getByTestId('chat-status-text')).toHaveTextContent('Making image');
    expect(image.getByTestId('chat-status-detail')).toHaveTextContent('Enhancing prompt with AI…');
    expect(image.queryByTestId('reply-pause')).toBeNull();
    expect(image.queryByTestId('reply-resume')).toBeNull();
    image.unmount();

    const loading = render(React.createElement(ChatStatusStrip, { chatId: 'chat-1', modelLoading: true, modelName: 'Qwen 3B' }));
    expect(loading.getByTestId('chat-status-text')).toHaveTextContent('Loading model');
    expect(loading.getByTestId('chat-status-detail')).toHaveTextContent('Qwen 3B');
    expect(loading.queryByTestId('reply-pause')).toBeNull();
    loading.unmount();

    useLiveProgress.setState({
      runs: {
        'chat-1': {
          key: 'chat-1', startedAt: 1, steps: [
            { id: 's1', text: 'Reading 2 of 5 files', outcome: 'running', startedAt: 1, lastActivityAt: 1 },
          ], files: [], left: [],
        },
      },
    });
    const live = render(React.createElement(ChatStatusStrip, { chatId: 'chat-1', generating: true }));
    expect(live.getByTestId('chat-status-text')).toHaveTextContent('Reading 2 of 5 files');
    expect(live.queryByTestId('reply-pause')).toBeNull();
  });

  it('renders nothing when no stage is active and replaces the stage in place when tokens arrive', () => {
    const { render } = requireRTL();
    const React = require('react');
    const { ChatStatusStrip } = require('../../../../src/screens/ChatScreen/StatusStrip');

    const idle = render(React.createElement(ChatStatusStrip, { chatId: 'chat-1' }));
    expect(idle.queryByTestId('chat-status-strip')).toBeNull();
    idle.unmount();

    const view = render(React.createElement(ChatStatusStrip, { chatId: 'chat-1', generating: true, thinking: true }));
    expect(view.getByTestId('chat-status-text')).toHaveTextContent('Thinking');
    view.rerender(React.createElement(ChatStatusStrip, { chatId: 'chat-1', generating: true, streaming: true, streamingChars: 3 }));
    expect(view.getAllByTestId('chat-status-strip')).toHaveLength(1);
    expect(view.getByTestId('chat-status-text')).toHaveTextContent('Generating');
  });

  it('announces a stage transition once on iOS', () => {
    const { render } = requireRTL();
    const React = require('react');
    const { AccessibilityInfo, Platform } = require('react-native');
    const original = Platform.OS;
    Platform.OS = 'ios';
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    try {
      const { ChatStatusStrip } = require('../../../../src/screens/ChatScreen/StatusStrip');
      const view = render(React.createElement(ChatStatusStrip, { chatId: 'chat-1', generating: true, thinking: true }));
      expect(announce).toHaveBeenCalledWith('Thinking');
      // A new character count in the same stage must not announce again.
      view.rerender(React.createElement(ChatStatusStrip, { chatId: 'chat-1', generating: true, streaming: true, streamingChars: 1 }));
      view.rerender(React.createElement(ChatStatusStrip, { chatId: 'chat-1', generating: true, streaming: true, streamingChars: 9 }));
      expect(announce.mock.calls.filter((call: unknown[]) => call[0] === 'Generating')).toHaveLength(1);
    } finally {
      announce.mockRestore();
      Platform.OS = original;
    }
  });
});
