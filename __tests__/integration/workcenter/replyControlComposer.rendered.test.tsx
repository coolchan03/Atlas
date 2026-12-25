/**
 * E06: the reply pause/resume panel and context budget must be reachable from the chat composer while a reply is
 * running or paused, and stay hidden on an idle or empty chat.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

function seedChat() {
  const { useChatStore } = require('../../../src/stores/chatStore');
  const { resumeReply } = require('../../../src/workcenter/replyControl');
  resumeReply('chat-1');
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

  it('shows the panel while a reply is generating, pauses and resumes the same chat, and hides when idle', () => {
    const { render, fireEvent } = requireRTL();
    const React = require('react');
    const { ComposerReplyControl } = require('../../../src/screens/ChatScreen/ChatMessageArea');
    const { isReplyPaused } = require('../../../src/workcenter/replyControl');

    const screen = render(React.createElement(ComposerReplyControl, { chatId: 'chat-1', generating: true }));
    expect(screen.getByTestId('reply-control')).toBeTruthy();
    expect(screen.getByTestId('reply-budget')).toHaveTextContent(/tokens used/);
    expect(screen.getByTestId('reply-state')).toHaveTextContent(/The reply runs normally/);

    fireEvent.press(screen.getByTestId('reply-pause'));
    expect(isReplyPaused('chat-1')).toBe(true);
    expect(screen.getByTestId('reply-state')).toHaveTextContent(/Pause requested/);

    // The reply stops before its next step, so the panel stays visible while paused even after the run flag clears.
    screen.rerender(React.createElement(ComposerReplyControl, { chatId: 'chat-1', generating: false }));
    expect(screen.getByTestId('reply-control')).toBeTruthy();

    fireEvent.press(screen.getByTestId('reply-resume'));
    expect(isReplyPaused('chat-1')).toBe(false);
    expect(screen.queryByTestId('reply-control')).toBeNull();
  });

  it('stays hidden on an empty idle chat and for a pause that belongs to another chat', () => {
    const { render } = requireRTL();
    const React = require('react');
    const { ComposerReplyControl } = require('../../../src/screens/ChatScreen/ChatMessageArea');
    const { pauseReply } = require('../../../src/workcenter/replyControl');
    pauseReply('other-chat');

    const screen = render(React.createElement(ComposerReplyControl, { chatId: null, generating: false }));
    expect(screen.queryByTestId('reply-control')).toBeNull();
    screen.rerender(React.createElement(ComposerReplyControl, { chatId: 'chat-1', generating: false }));
    expect(screen.queryByTestId('reply-control')).toBeNull();

    screen.rerender(React.createElement(ComposerReplyControl, { chatId: 'chat-1', generating: true }));
    expect(screen.getByTestId('reply-control')).toBeTruthy();
    expect(screen.getByTestId('reply-state')).toHaveTextContent(/The reply runs normally/);
  });
});
