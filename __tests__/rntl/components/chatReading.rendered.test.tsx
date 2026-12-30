/** Reading a chat: maths and task lists drawn, suggested next messages, outline, duplicate, and day and date headings. */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ChatInput } from '../../../src/components/ChatInput';
import { MarkdownText } from '../../../src/components/MarkdownText';
import { CodeBlockView } from '../../../src/components/codeView/CodeBlockView';
import { readableText } from '../../../src/components/readableText';
import { useReadingPrefs } from '../../../src/chats/readingPrefs';
import { chatListHeadings, messageDayLabels } from '../../../src/chats/dayLabels';
import { useChatStore } from '../../../src/stores/chatStore';
import RNFS from 'react-native-fs';
import { ChatsListScreen } from '../../../src/screens/ChatsListScreen';
import { useChatDrafts } from '../../../src/chats/draftStore';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn(), setOptions: jest.fn(), addListener: () => () => {} }),
  useIsFocused: () => true,
  useRoute: () => ({ params: {} }),
}));

const answer = 'Open a shop by writing a short plan, checking local permits, and testing the idea with ten people first.';
const chat = () => {
  const id = useChatStore.getState().createConversation('model-a', 'Shop plan');
  useChatStore.getState().addMessage(id, { role: 'user', content: 'How do I open a shop?' });
  useChatStore.getState().addMessage(id, { role: 'assistant', content: answer });
  const onSend = jest.fn();
  render(<ChatInput onSend={onSend} conversationId={id} />);
  const run = (text: string) => { fireEvent.changeText(screen.getByTestId('chat-input'), text); fireEvent.press(screen.getByTestId('send-button')); };
  return { id, onSend, run };
};

it('draws maths and task boxes, and leaves prices and code alone', () => {
  expect(readableText('Area is $\\pi r^2$ and $$x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$$')).toContain('x = (-b ± √(b² - 4ac))/2a');
  expect(readableText('Area is $\\pi r^2$')).toBe('Area is π r²');
  expect(readableText('It costs $5 now and $10 later.')).toBe('It costs $5 now and $10 later.');
  expect(readableText('See \\[1\\], which is \\(optional\\).')).toBe('See \\[1\\], which is \\(optional\\).');
  expect(readableText('Run `echo $HOME$PATH` or:\n```sh\necho "\\(x\\)" - [ ] no\n```')).toBe('Run `echo $HOME$PATH` or:\n```sh\necho "\\(x\\)" - [ ] no\n```');
  render(<MarkdownText>{'- [ ] Permit\n- [x] Plan\n\nSum: \\(a_1 + a_2 \\le 10\\)'}</MarkdownText>);
  expect(screen.getByText(/☐ Permit/)).toBeTruthy();
  expect(screen.getByText(/☑️? ?Plan|☑\uFE0E Plan/)).toBeTruthy();
  expect(screen.getByText(/a₁ \+ a₂ ≤ 10/)).toBeTruthy();
});

it('offers next messages under an answer, sends the one picked, and can be turned off', () => {
  const { onSend } = chat();
  fireEvent.press(screen.getByTestId('reply-chip-example'));
  expect(onSend.mock.calls[0][0]).toBe('Give one concrete example of that.');
  fireEvent.changeText(screen.getByTestId('chat-input'), 'My own question');
  expect(screen.queryByTestId('reply-chips')).toBeNull();
  fireEvent.changeText(screen.getByTestId('chat-input'), 'word '.repeat(200));
  expect(screen.getByTestId('draft-size')).toHaveTextContent('200 words, about 250 tokens');
  fireEvent.changeText(screen.getByTestId('chat-input'), '');
  useReadingPrefs.getState().set({ replyChips: false });
  return waitFor(() => expect(screen.queryByTestId('reply-chips')).toBeNull());
});

it('lists the questions of a chat and makes a copy of it', async () => {
  const { id, onSend, run } = chat();
  run('/outline');
  expect(screen.getByTestId('command-note')).toHaveTextContent('1. How do I open a shop?');
  run('/duplicate');
  await waitFor(() => expect(screen.getByTestId('command-note')).toHaveTextContent('Made a copy of the text. Find it under Chats.'));
  const copy = useChatStore.getState().conversations.find((c) => c.title === 'Shop plan (copy)')!;
  expect(copy.id).not.toBe(id);
  expect(copy.messages.map((m) => m.content)).toEqual(['How do I open a shop?', answer]);
  expect(onSend).not.toHaveBeenCalled();
});

it('wraps long code lines when asked', () => {
  render(<CodeBlockView code={'const line = 1;'} info="js" />);
  expect(screen.queryByTestId('code-view-wrapped')).toBeNull();
  fireEvent.press(screen.getByTestId('code-view-wrap'));
  expect(screen.getByTestId('code-view-wrapped')).toBeTruthy();
});

it('names where each day and each date group starts', () => {
  const now = new Date(2026, 5, 10, 12);
  const at = (day: number) => new Date(2026, 5, day, 9).getTime();
  expect([...messageDayLabels([{ id: 'a', timestamp: at(9) }, { id: 'b', timestamp: at(9) }, { id: 'c', timestamp: at(10) }], now)]).toEqual([['a', 'Yesterday'], ['c', 'Today']]);
  expect(messageDayLabels([{ id: 'a', timestamp: at(10) }], now).size).toBe(0);
  const row = (id: string, day: number, pinned = false) => ({ id, pinned, updatedAt: new Date(at(day)).toISOString() });
  expect([...chatListHeadings([row('p', 1, true), row('t', 10), row('w', 6), row('o', -30)], now).values()]).toEqual(['Pinned', 'Today', 'Previous 7 days', 'Older']);
});

it('saves every open chat to one file, without private ones', async () => {
  const { run } = chat();
  const hidden = useChatStore.getState().createConversation('model-a', 'Secret', undefined, true);
  useChatStore.getState().addMessage(hidden, { role: 'user', content: 'keep this to myself' });
  const wrote = jest.spyOn(RNFS, 'writeFile');
  run('/saveall');
  await waitFor(() => expect(screen.getByTestId('command-note')).toHaveTextContent(/^Saved \d+ chats? to all-chats-/));
  const [, text] = wrote.mock.calls[wrote.mock.calls.length - 1];
  expect(text).toContain('How do I open a shop?');
  expect(text).not.toContain('keep this to myself');
});

it('shows an unsent message in the chat list', () => {
  const id = useChatStore.getState().createConversation('model-a', 'Half written');
  useChatStore.getState().addMessage(id, { role: 'user', content: 'Hello' });
  useChatDrafts.getState().setDraft(id, 'And another thing');
  render(<ChatsListScreen />);
  expect(screen.getByText('Draft: And another thing')).toBeTruthy();
});
