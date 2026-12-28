/** CHAT-02 reply density: sender/time once per group, one overflow menu, hugging bubbles and long replies. */
import React from 'react';
import { fireEvent, render, within } from '@testing-library/react-native';
import { ChatMessage } from '../../../src/components/ChatMessage';
import { messageGroupFlags } from '../../../src/chats/messageGroups';
import { createAssistantMessage, createUserMessage } from '../../utils/factories';

const flat = (style: any): Record<string, any> => Array.isArray(style)
  ? Object.assign({}, ...style.filter(Boolean).map(flat))
  : (style ?? {});

function renderGrouped(messages: any[]) {
  const flags = messageGroupFlags(messages);
  return render(
    <>
      {messages.map((message, i) => (
        <ChatMessage
          key={message.id}
          message={message}
          groupStart={flags[i].groupStart}
          groupEnd={flags[i].groupEnd}
          showActions
        />
      ))}
    </>
  );
}

describe('ChatMessage grouping and density (CHAT-02)', () => {
  it('shows sender and time once per group and lets the overflow button open the ONE action menu', () => {
    const messages = [createAssistantMessage('First'), createAssistantMessage('Second'), createAssistantMessage('Third')];
    const view = renderGrouped(messages);
    expect(view.getAllByTestId('message-sender')).toHaveLength(1);
    expect(view.getAllByTestId('message-sender')[0]).toHaveTextContent('Shelly');
    expect(view.getAllByTestId('message-time')).toHaveLength(1);
    expect(view.getAllByTestId('shelly-reply-art')).toHaveLength(1);
    expect(view.getAllByLabelText('Message actions')).toHaveLength(3);

    fireEvent.press(view.getByTestId(`message-actions-${messages[1].id}`));
    expect(view.getAllByTestId('action-menu')).toHaveLength(1);
    fireEvent.press(view.getByTestId('action-copy'));
    expect(view.queryByTestId('action-menu')).toBeNull();
  });

  it('starts a new group with its own sender and time when the sender changes', () => {
    const messages = [createUserMessage('Question'), createAssistantMessage('Answer')];
    const view = renderGrouped(messages);
    expect(view.getAllByTestId('message-sender').map((node: any) => node.props.children)).toEqual(['You', 'Shelly']);
    expect(view.getAllByTestId('message-time')).toHaveLength(2);
  });

  it('uses 6–10dp group gaps and 8–12dp message padding', () => {
    const view = renderGrouped([createAssistantMessage('First'), createAssistantMessage('Second'), createAssistantMessage('Third')]);
    const bubbles = view.getAllByTestId('assistant-message');
    expect(flat(bubbles[0].props.style)).toMatchObject({ marginVertical: 3, marginTop: 7 });
    expect(flat(bubbles[1].props.style)).toMatchObject({ marginVertical: 3 });
    expect(flat(bubbles[1].props.style).marginTop).toBeUndefined();
    expect(flat(bubbles[2].props.style)).toMatchObject({ marginVertical: 3, marginBottom: 3 });
    view.unmount();

    const user = render(<ChatMessage message={createUserMessage('My question')} />);
    const userBubble = flat((user.getByTestId('user-message').children[1] as any).props.style);
    expect(userBubble).toMatchObject({ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16 });
  });

  it('lets a short reply hug its content and keeps the shell art outside editable text', () => {
    const view = render(<ChatMessage message={createAssistantMessage('Hi')} />);
    expect(view.getByText('Hi')).toBeTruthy();
    const bubble = flat(view.getByTestId('assistant-message').children[1] as any);
    expect(bubble.minWidth).toBeUndefined();
    // The Shelly art is a sibling of the message bubble, not inside editable text or the status row.
    expect(within(view.getByTestId('assistant-message')).queryByTestId('shelly-reply-art')).toBeNull();
    expect(view.getByTestId('shelly-reply-art')).toBeTruthy();
  });

  it('renders a one-word reply and a 500-line reply without adding duplicate sender or time rows', () => {
    const oneWord = render(<ChatMessage message={createAssistantMessage('Yes')} />);
    expect(oneWord.getByText('Yes')).toBeTruthy();
    expect(oneWord.getAllByTestId('message-sender')).toHaveLength(1);
    expect(oneWord.getAllByTestId('message-time')).toHaveLength(1);
    oneWord.unmount();

    const long = Array.from({ length: 500 }, (_, i) => `Line ${i + 1}`).join('\n');
    const view = render(<ChatMessage message={createAssistantMessage(long)} showActions />);
    expect(view.queryByText(/Line 500/)).not.toBeNull();
    expect(view.getAllByTestId('message-sender')).toHaveLength(1);
    expect(view.getAllByTestId('message-time')).toHaveLength(1);
    expect(view.getAllByLabelText('Message actions')).toHaveLength(1);
  });
});
