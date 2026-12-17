/** A code block in a reply: numbered lines, folding of long code, find, and save into Artifacts linked to the reply. */
const mockNavigateRef = jest.fn();
jest.mock('../../src/utils/navigationRef', () => ({ navigationRef: { navigate: (...a: unknown[]) => mockNavigateRef(...a) } }));
import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { MarkdownText } from '../../src/components/MarkdownText';
import { useChatStore } from '../../src/stores/chatStore';
import { useProjectStore } from '../../src/stores/projectStore';
import { useArtifacts } from '../../src/artifacts/store';

const longCode = Array.from({ length: 30 }, (_, i) => `const v${i} = ${i};`).join('\n');
const reply = `Here it is:\n\n\`\`\`ts title=src/values.ts\n${longCode}\n\`\`\``;

beforeEach(() => {
  mockNavigateRef.mockClear();
  useProjectStore.setState({ projects: [] } as never);
  useArtifacts.setState({ artifacts: [] });
  useChatStore.setState({ activeConversationId: 'c1', conversations: [{ id: 'c1', title: 'Values', messages: [{ id: 'm1', role: 'assistant', content: reply }] }] } as never);
});

it('names the file, folds long code and shows it all on request', () => {
  const screen = render(<MarkdownText>{reply}</MarkdownText>);
  expect(screen.getByTestId('code-view-title').props.children).toBe('src/values.ts · typescript · 30 lines');
  expect(screen.queryByText(/v20 = 20;/)).toBeNull();
  fireEvent.press(screen.getByTestId('code-view-expand'));
  expect(screen.getByText(/v29 = 29;/)).toBeTruthy();
});

it('finds matching lines', () => {
  const screen = render(<MarkdownText>{reply}</MarkdownText>);
  fireEvent.press(screen.getByTestId('code-view-find'));
  fireEvent.changeText(screen.getByTestId('code-view-query'), 'v2');
  expect(screen.getByTestId('code-view-hits').props.children).toBe('11 lines');
  expect(screen.getAllByTestId('code-view-hit')).toHaveLength(11);
});

it('saves the code to Artifacts linked to its reply and opens it there', () => {
  const screen = render(<MarkdownText>{reply}</MarkdownText>);
  fireEvent.press(screen.getByTestId('code-view-save'));
  const saved = useArtifacts.getState().artifacts[0];
  expect(saved.title).toBe('src/values.ts');
  expect(saved.revisions[0].text).toBe(longCode);
  expect(saved.source).toEqual(expect.objectContaining({ conversationId: 'c1', messageId: 'm1' }));
  expect(mockNavigateRef).toHaveBeenCalledWith('Artifacts', { artifactId: saved.id });
});

it('does not save code from a private chat', () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  useChatStore.setState({ conversations: [{ id: 'c1', title: 'Values', isPrivate: true, messages: [{ id: 'm1', role: 'assistant', content: reply }] }] } as never);
  const screen = render(<MarkdownText>{reply}</MarkdownText>);
  fireEvent.press(screen.getByTestId('code-view-save'));
  expect(useArtifacts.getState().artifacts).toEqual([]);
  expect(alert).toHaveBeenCalledWith('Cannot save code', expect.any(String));
  alert.mockRestore();
});
