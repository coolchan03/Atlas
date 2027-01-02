/**
 * The Test in sandbox button in a coding chat: it is shown only in a coding chat, and pressing it runs the files the last coding task wrote
 * and posts the verdict to the chat. A website opens as one rendered page with its CSS and JS inlined and network allowed; other safe files open in the protected preview.
 * Fakes the chat store write, the sandbox host and the preview navigation.
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { CodingTestBar } from '../../../src/coding/CodingTestBar';
import { useCodingRunMeasure } from '../../../src/coding/codingRunMeasure';
import { useChatStore } from '../../../src/stores/chatStore';
import { openBeside } from '../../../src/tablet/workspaceStore';

jest.mock('../../../src/stores/chatStore', () => ({ useChatStore: { getState: jest.fn() } }));
jest.mock('../../../src/tablet/workspaceStore', () => ({ openBeside: jest.fn(() => 'fullScreen') }));
jest.mock('../../../src/services/sandbox/sandboxTools', () => ({
  runCheckPageTool: jest.fn(async () => 'The page loaded with no errors.\nVisible text:\nHello'),
  runSandboxTool: jest.fn(async () => 'Java check: no structure problems found.'),
}));

const addMessage = jest.fn();
const JAVA = 'public class A {\n  public static void main(String[] args) {\n    System.out.println("hi");\n  }\n}\n';
const HTML = '<!doctype html><html><body><h1>Hello</h1></body></html>';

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
  expect(openBeside).toHaveBeenCalledWith('CodePreview', expect.objectContaining({ language: 'text', code: JAVA, title: 'A.java' }), 'A.java');
});

it('opens an HTML page as a rendered site preview when the sandbox test runs', async () => {
  useCodingRunMeasure.setState({ last: { label: 'page', durationMs: 5, files: [{ path: 'site/index.html', content: HTML, summary: 'Home page.' }] } as never });
  const { getByTestId } = render(<CodingTestBar conversationId="c1" show />);

  fireEvent.press(getByTestId('coding-test-sandbox'));

  await waitFor(() => expect(addMessage).toHaveBeenCalledTimes(1));
  expect(openBeside).toHaveBeenCalledWith('CodePreview', expect.objectContaining({
    language: 'html', title: 'index.html', allowScripts: true, code: expect.stringContaining('<h1>Hello</h1>'),
  }), 'index.html');
  const preview = (openBeside as jest.Mock).mock.calls[0][1];
  expect(preview.code).toContain('default-src * data: blob:');
  expect(preview.code).toContain("script-src * 'unsafe-inline'");
  expect(preview.code).toContain('connect-src *');
  expect(addMessage.mock.calls[0][1].content).toMatch(/PASS site\/index\.html/);
});

it('opens Markdown in the safe preview too', async () => {
  useCodingRunMeasure.setState({ last: { label: 'docs', durationMs: 5, files: [{ path: 'README.md', content: '# Hello', summary: 'Read me.' }] } as never });
  const { getByTestId } = render(<CodingTestBar conversationId="c1" show />);

  fireEvent.press(getByTestId('coding-test-sandbox'));

  await waitFor(() => expect(addMessage).toHaveBeenCalledTimes(1));
  expect(openBeside).toHaveBeenCalledWith('CodePreview', { language: 'markdown', code: '# Hello', title: 'README.md' }, 'README.md');
});

it('renders without looping when no coding task has run yet', () => {
  useCodingRunMeasure.setState({ last: null });
  const { getByText } = render(<CodingTestBar conversationId="c1" show />);
  expect(getByText('Ask for some code, then test it here.')).toBeTruthy();
});
