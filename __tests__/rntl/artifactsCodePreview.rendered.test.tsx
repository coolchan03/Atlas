/** A saved code artifact previews in the same code viewer as chat, without offering to save itself again. */
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: { artifactId: 'code-1' } }),
}));
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { ArtifactsScreen } from '../../src/screens/ArtifactsScreen';
import { useArtifacts } from '../../src/artifacts/store';
import { useChatStore } from '../../src/stores/chatStore';
import { useProjectStore } from '../../src/stores/projectStore';

beforeEach(() => {
  useProjectStore.setState({ projects: [] } as never);
  useChatStore.setState({ conversations: [] } as never);
  useArtifacts.setState({ artifacts: [{ id: 'code-1', title: 'tools/run.py', format: 'code', language: 'python', revisions: [{ id: 'r1', text: 'def run():\n    return 1', createdAt: 1 }] }] });
});

it('shows the file name, language and numbered lines, with no save button', () => {
  const screen = render(<ArtifactsScreen />);
  fireEvent.press(screen.getByText('Preview'));
  expect(screen.getByTestId('artifact-code-preview')).toBeTruthy();
  expect(screen.getByTestId('code-view-title').props.children).toBe('tools/run.py · python · 2 lines');
  expect(screen.queryByTestId('code-view-save')).toBeNull();
  expect(screen.getByTestId('copy-code-copy-code')).toBeTruthy();
});
