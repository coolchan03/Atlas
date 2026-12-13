/**
 * The Test in sandbox button in a coding chat: it is shown only in a coding chat, and pressing it runs the files the last coding task wrote
 * and posts the verdict to the chat. Java is check-only, so it runs without a JavaScript engine. Fakes only the chat store write.
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { CodingTestBar } from '../../../src/coding/CodingTestBar';
import { useCodingRunMeasure } from '../../../src/coding/codingRunMeasure';
import { useChatStore } from '../../../src/stores/chatStore';

jest.mock('../../../src/stores/chatStore', () => ({ useChatStore: { getState: jest.fn() } }));

const addMessage = jest.fn();
const JAVA = 'public class A {\n  public static void main(String[] args) {\n    System.out.println("hi");\n  }\n}\n';

beforeEach(() => {
  jest.clearAllMocks();
  (useChatStore.getState as jest.Mock).mockReturnValue({ addMessage });
  useCodingRunMeasure.setState({ last: { label: 'x', durationMs: 5, files: [{ path: 'A.java', content: JAVA, summary: 'A.' }] } as never });
});

it('is hidden in an ordinary chat', () => {
  const { queryByTestId } = render(<CodingTestBar conversationId="c1" show={false} />);
  expect(queryByTestId('coding-test-bar')).toBeNull();
});

it('tests the last written files and posts the verdict to the chat', async () => {
  const { getByTestId, getByText } = render(<CodingTestBar conversationId="c1" show />);
  expect(getByText('Tests the 1 file written last.')).toBeTruthy();

  fireEvent.press(getByTestId('coding-test-sandbox'));

  await waitFor(() => expect(addMessage).toHaveBeenCalledTimes(1));
  const [chatId, message] = addMessage.mock.calls[0];
  expect(chatId).toBe('c1');
  expect(message.content).toMatch(/PASS A\.java/);
  expect(message.content).toMatch(/All 1 tested files passed\./);
});

it('renders without looping when no coding task has run yet', () => {
  useCodingRunMeasure.setState({ last: null });
  const { getByText } = render(<CodingTestBar conversationId="c1" show />);
  expect(getByText('Ask for some code, then test it here.')).toBeTruthy();
});
