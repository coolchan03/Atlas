/** Slash commands through the real composer: they act on the chat or send a ready message, never the raw command. */
import React from 'react';
import { Clipboard } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { ChatInput } from '../../../src/components/ChatInput';
import { useChatStore } from '../../../src/stores/chatStore';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn() }),
}));

const setup = () => {
  const id = useChatStore.getState().createConversation('model-a', 'Shop plan');
  useChatStore.getState().addMessage(id, { role: 'user', content: 'How do I open a shop?' });
  useChatStore.getState().addMessage(id, { role: 'assistant', content: 'Start with a plan.\n```js\nconst a = 1;\n```' });
  const onSend = jest.fn();
  const view = render(<ChatInput onSend={onSend} conversationId={id} />);
  const type = (text: string) => { fireEvent.changeText(view.getByTestId('chat-input'), text); };
  const run = (text: string) => { type(text); fireEvent.press(view.getByTestId('send-button')); };
  return { id, onSend, view, type, run };
};

it('suggests commands and runs them without sending', () => {
  const copied = jest.spyOn(Clipboard, 'setString');
  const { id, onSend, view, type, run } = setup();
  type('/ex');
  expect(view.getByTestId('command-suggestion-export')).toBeTruthy();
  run('/export');
  expect(copied).toHaveBeenLastCalledWith(expect.stringContaining('# Shop plan'));
  expect(view.getByTestId('command-note')).toHaveTextContent('Copied the whole chat as Markdown.');
  run('/code');
  expect(copied).toHaveBeenLastCalledWith('const a = 1;');
  run('/title Opening a shop');
  expect(useChatStore.getState().conversations.find((c) => c.id === id)?.title).toBe('Opening a shop');
  run('/status');
  expect(view.getByTestId('command-note')).toHaveTextContent(/2 messages/);
  expect(onSend).not.toHaveBeenCalled();
});

it('turns a command into a ready message, and leaves other text alone', () => {
  const { onSend, run } = setup();
  run('/shorter');
  expect(onSend.mock.calls[0][0]).toBe('Rewrite your last answer, shorter.');
  run('/plan the launch');
  expect(onSend.mock.calls[1][0]).toContain('the launch');
  run('/usr/bin is a folder');
  expect(onSend.mock.calls[2][0]).toBe('/usr/bin is a folder');
});
