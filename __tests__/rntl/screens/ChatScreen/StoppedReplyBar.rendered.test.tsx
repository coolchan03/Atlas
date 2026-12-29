/** After Stop leaves part of a reply, the chat offers Resume (continue from where it stopped) or Dismiss. */
import { installNativeBoundary, requireRTL } from '../../../harness/nativeBoundary';

const colors = {
  primary: '#0a7', text: '#111', textSecondary: '#555', border: '#ddd', surface: '#f5f5f5', background: '#fff',
};
const messages = [
  { id: 'u1', role: 'user', content: 'Explain the lease', timestamp: 1 },
  { id: 'a1', role: 'assistant', content: 'The lease says the rent is', timestamp: 2 },
];

function setup() {
  installNativeBoundary({ fs: true });
  const { useStoppedReplyStore } = require('../../../../src/chats/stoppedReplyStore');
  useStoppedReplyStore.setState({ stopped: {} });
  return require('../../../../src/screens/ChatScreen/StoppedReplyBar');
}

describe('StoppedReplyBar', () => {
  it('offers Resume after Stop, continues from the shown text, and clears the offer', () => {
    const { StoppedReplyBar } = setup();
    const { render, fireEvent, act } = requireRTL();
    const React = require('react');
    const { markReplyStopped, useStoppedReplyStore } = require('../../../../src/chats/stoppedReplyStore');
    const { continuationInstruction } = require('../../../../src/chats/interruptedResponse');
    const onResume = jest.fn();
    const view = render(React.createElement(StoppedReplyBar, { chatId: 'chat-1', messages, busy: false, colors, onResume }));
    expect(view.queryByTestId('stopped-reply-bar')).toBeNull();

    act(() => { markReplyStopped('chat-1'); });
    view.rerender(React.createElement(StoppedReplyBar, { chatId: 'chat-1', messages, busy: false, colors, onResume }));
    expect(view.getByTestId('stopped-reply-bar')).toBeTruthy();
    expect(view.getByText('Reply stopped')).toBeTruthy();

    fireEvent.press(view.getByTestId('stopped-reply-resume'));
    expect(onResume).toHaveBeenCalledWith(continuationInstruction());
    expect(useStoppedReplyStore.getState().stopped['chat-1']).toBeUndefined();
    view.rerender(React.createElement(StoppedReplyBar, { chatId: 'chat-1', messages, busy: false, colors, onResume }));
    expect(view.queryByTestId('stopped-reply-bar')).toBeNull();
  });

  it('dismisses the offer without sending anything', () => {
    const { StoppedReplyBar } = setup();
    const { render, fireEvent, act } = requireRTL();
    const React = require('react');
    const { markReplyStopped, useStoppedReplyStore } = require('../../../../src/chats/stoppedReplyStore');
    const onResume = jest.fn();
    act(() => { markReplyStopped('chat-1'); });
    const view = render(React.createElement(StoppedReplyBar, { chatId: 'chat-1', messages, busy: false, colors, onResume }));
    fireEvent.press(view.getByTestId('stopped-reply-dismiss'));
    expect(onResume).not.toHaveBeenCalled();
    expect(useStoppedReplyStore.getState().stopped['chat-1']).toBeUndefined();
  });

  it('stays hidden when the stop left no assistant text, while another reply runs, or in another chat', () => {
    const { StoppedReplyBar } = setup();
    const { render, act } = requireRTL();
    const React = require('react');
    const { markReplyStopped } = require('../../../../src/chats/stoppedReplyStore');
    act(() => { markReplyStopped('chat-1'); });
    const noText = [messages[0]];
    const view = render(React.createElement(StoppedReplyBar, { chatId: 'chat-1', messages: noText, busy: false, colors, onResume: jest.fn() }));
    expect(view.queryByTestId('stopped-reply-bar')).toBeNull();
    view.rerender(React.createElement(StoppedReplyBar, { chatId: 'chat-1', messages, busy: true, colors, onResume: jest.fn() }));
    expect(view.queryByTestId('stopped-reply-bar')).toBeNull();
    view.rerender(React.createElement(StoppedReplyBar, { chatId: 'chat-2', messages, busy: false, colors, onResume: jest.fn() }));
    expect(view.queryByTestId('stopped-reply-bar')).toBeNull();
  });
});
