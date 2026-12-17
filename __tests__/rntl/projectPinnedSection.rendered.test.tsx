const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
}));
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { ProjectPinnedSection } from '../../src/screens/ProjectPinnedSection';
import { usePins } from '../../src/pins/store';
import { useArtifacts } from '../../src/artifacts/store';
import { useChatStore } from '../../src/stores/chatStore';
import { useProjectStore } from '../../src/stores/projectStore';

beforeEach(() => {
  mockNavigate.mockClear();
  useProjectStore.setState({ projects: [{ id: 'biz', name: 'Northstar', description: '', systemPrompt: '', createdAt: '', updatedAt: '' }] } as never);
  useChatStore.setState({ conversations: [{ id: 'c1', title: 'Pricing', projectId: 'biz', messages: [] }] } as never);
  usePins.setState({ pins: [{ id: 'm1', text: 'Charge 90 an hour', role: 'assistant', conversationId: 'c1', conversationTitle: 'Pricing', pinnedAt: 1 }] });
  useArtifacts.setState({ artifacts: [{ id: 'a1', title: 'Price list', format: 'text', source: { conversationId: 'c1', messageId: 'm1' }, revisions: [{ id: 'r1', text: 'x', createdAt: 2 }] }] });
});

it('lists this project\'s pins and artifacts and opens the originals', () => {
  const screen = render(<ProjectPinnedSection projectId="biz" />);
  fireEvent.press(screen.getByTestId('project-pinned-artifact-a1'));
  expect(mockNavigate).toHaveBeenCalledWith('Artifacts', { artifactId: 'a1' });
  fireEvent.press(screen.getByTestId('project-pinned-pin-m1'));
  expect(mockNavigate).toHaveBeenCalledWith('Chat', { conversationId: 'c1' });
});

it('shows nothing for a project with no pins', () => {
  const screen = render(<ProjectPinnedSection projectId="other" />);
  expect(screen.queryByTestId('project-pinned')).toBeNull();
});
