/**
 * E06: the reply pause/resume action must be reachable from the chat composer while a reply is running or paused,
 * stay hidden on an idle or empty chat, and show token use only when the advanced AI-usage setting is on.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

function seedChat() {
  const { useChatStore } = require('../../../src/stores/chatStore');
  const { useAppStore } = require('../../../src/stores/appStore');
  const { resumeReply } = require('../../../src/workcenter/replyControl');
  resumeReply('chat-1');
  useAppStore.getState().updateSettings({ showGenerationDetails: false });
  useChatStore.setState({
    conversations: [{
      id: 'chat-1', title: 'Tax work',
      messages: [{ id: 'm1', role: 'user', content: 'x'.repeat(400) }],
    }],
    activeConversationId: 'chat-1',
  });
}

describe('composer reply control (E06)', () => {
  beforeEach(() => {
    installNativeBoundary({ fs: true });
    seedChat();
  });

  it('shows one small pause or resume button while a reply runs, and hides when idle', () => {
    const { render, fireEvent } = requireRTL();
    const React = require('react');
    const { ComposerReplyControl } = require('../../../src/screens/ChatScreen/ChatMessageArea');
    const { isReplyPaused } = require('../../../src/workcenter/replyControl');

    const screen = render(React.createElement(ComposerReplyControl, { chatId: 'chat-1', generating: true }));
    expect(screen.getByTestId('reply-control')).toBeTruthy();
    expect(screen.queryByTestId('reply-budget')).toBeNull();
    expect(screen.queryByTestId('reply-state')).toBeNull();
    expect(screen.queryByTestId('composer-reply-status')).toBeNull();

    fireEvent.press(screen.getByTestId('reply-pause'));
    expect(isReplyPaused('chat-1')).toBe(true);
    expect(screen.getByTestId('reply-resume')).toBeTruthy();

    // The reply stops before its next step, so the control stays visible while paused even after the run flag clears.
    screen.rerender(React.createElement(ComposerReplyControl, { chatId: 'chat-1', generating: false }));
    expect(screen.getByTestId('reply-control')).toBeTruthy();
    fireEvent.press(screen.getByTestId('reply-resume'));
    expect(isReplyPaused('chat-1')).toBe(false);
    screen.rerender(React.createElement(ComposerReplyControl, { chatId: 'chat-1', generating: false }));
    expect(screen.queryByTestId('reply-control')).toBeNull();
  });

  it('shows the context token estimate only when AI usage details are on', () => {
    const { render } = requireRTL();
    const React = require('react');
    const { useAppStore } = require('../../../src/stores/appStore');
    const { ComposerReplyControl } = require('../../../src/screens/ChatScreen/ChatMessageArea');
    useAppStore.getState().updateSettings({ showGenerationDetails: true });
    const screen = render(React.createElement(ComposerReplyControl, { chatId: 'chat-1', generating: true }));
    expect(screen.getByTestId('reply-budget')).toHaveTextContent(/tokens used/);
    useAppStore.getState().updateSettings({ showGenerationDetails: false });
  });

  it('stays hidden on an empty idle chat and for a pause that belongs to another chat', () => {
    const { render } = requireRTL();
    const React = require('react');
    const { ComposerReplyControl } = require('../../../src/screens/ChatScreen/ChatMessageArea');
    const { pauseReply, resumeReply } = require('../../../src/workcenter/replyControl');
    pauseReply('other-chat');

    const screen = render(React.createElement(ComposerReplyControl, { chatId: null, generating: false }));
    expect(screen.queryByTestId('reply-control')).toBeNull();
    screen.rerender(React.createElement(ComposerReplyControl, { chatId: 'chat-1', generating: false }));
    expect(screen.queryByTestId('reply-control')).toBeNull();

    screen.rerender(React.createElement(ComposerReplyControl, { chatId: 'chat-1', generating: true }));
    expect(screen.getByTestId('reply-control')).toBeTruthy();
    expect(screen.getByTestId('reply-pause')).toBeTruthy();
    expect(screen.queryByTestId('reply-state')).toBeNull();
    resumeReply('other-chat');
  });
});
