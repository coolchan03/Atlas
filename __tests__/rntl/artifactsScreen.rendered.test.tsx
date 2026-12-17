/**
 * The Artifacts screen: saving an edit adds a version, an earlier version can be shown again, and the artifact links back to
 * the chat it came from only while that chat is still ordinary. A chat made private afterwards is not named.
 */
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
  useRoute: () => ({ params: { artifactId: 'art-1' } }),
}));
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { ArtifactsScreen } from '../../src/screens/ArtifactsScreen';
import { useArtifacts } from '../../src/artifacts/store';
import { useChatStore } from '../../src/stores/chatStore';
import { useProjectStore } from '../../src/stores/projectStore';

const chat = (extra: Record<string, unknown> = {}) => ({ id: 'chat-1', title: 'Pricing ideas', messages: [{ id: 'm1', role: 'assistant', content: 'Draft' }], ...extra });

beforeEach(() => {
  mockNavigate.mockClear();
  useProjectStore.setState({ projects: [] } as never);
  useChatStore.setState({ conversations: [chat()] } as never);
  useArtifacts.setState({ artifacts: [{ id: 'art-1', title: 'Price list', format: 'text', source: { conversationId: 'chat-1', messageId: 'm1' }, revisions: [{ id: 'r1', text: 'Basic 10', createdAt: 1 }] }] });
});

it('saves an edit as a new version and shows the earlier one again', () => {
  const screen = render(<ArtifactsScreen />);
  fireEvent.changeText(screen.getByTestId('artifact-text'), 'Basic 12');
  fireEvent.press(screen.getByTestId('artifact-save'));
  const revisions = useArtifacts.getState().artifacts[0].revisions;
  expect(revisions.map((r) => r.text)).toEqual(['Basic 10', 'Basic 12']);
  fireEvent.press(screen.getByTestId('artifact-version-1'));
  expect(screen.getByText('Basic 10')).toBeTruthy();
});

it('opens the chat the artifact came from', () => {
  const screen = render(<ArtifactsScreen />);
  expect(screen.getByText('Made in "Pricing ideas"')).toBeTruthy();
  fireEvent.press(screen.getByTestId('artifact-source-open'));
  expect(mockNavigate).toHaveBeenCalledWith('Chat', { conversationId: 'chat-1' });
});

it('does not name or open a source chat that has since been made private', () => {
  const screen = render(<ArtifactsScreen />);
  act(() => { useChatStore.setState({ conversations: [chat({ isPrivate: true })] } as never); });
  expect(screen.queryByText(/Pricing ideas/)).toBeNull();
  expect(screen.queryByTestId('artifact-source-open')).toBeNull();
  expect(screen.getByTestId('artifact-source-hidden')).toBeTruthy();
});
