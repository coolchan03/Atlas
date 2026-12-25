/** Project edit saves and loads the project's chat setting overrides (answer style, reply length, temperature). */
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';

const mockNav = { navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn(), addListener: jest.fn(() => jest.fn()) };
let mockParams: any = {};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNav,
  useRoute: () => ({ params: mockParams }),
  useFocusEffect: jest.fn(),
  useIsFocused: () => true,
}));

import { ProjectEditScreen } from '../../../src/screens/ProjectEditScreen';
import { useProjectStore } from '../../../src/stores/projectStore';

beforeEach(() => {
  mockParams = {};
  mockNav.goBack.mockClear();
});

it('saves answer style, reply length and temperature overrides on a new project', () => {
  const view = render(<ProjectEditScreen />);
  fireEvent.changeText(view.getByPlaceholderText('e.g., Spanish Learning, Code Review'), 'Book writing');
  fireEvent.press(view.getByText('Detailed'));
  fireEvent.press(view.getByText('8K'));
  fireEvent.press(view.getByText('Very creative (1.1)'));
  fireEvent.press(view.getByText('Save'));
  const made = useProjectStore.getState().projects.find((p) => p.name === 'Book writing')!;
  expect(made.chatOverrides).toEqual({ answerStyle: 'detailed', replyLength: 8192, temperature: 1.1 });
});

it('loads saved overrides when editing, and Use chat settings clears one', async () => {
  const project = useProjectStore.getState().createProject({
    name: 'Novel', description: '', systemPrompt: '',
    chatOverrides: { answerStyle: 'detailed', replyLength: 'auto', temperature: 0.9 },
  });
  mockParams = { projectId: project.id };
  const view = render(<ProjectEditScreen />);
  await waitFor(() => expect(view.getByText('Detailed')).toBeTruthy());
  fireEvent.press(view.getAllByText('Use chat settings')[0]);
  fireEvent.press(view.getByText('Save'));
  expect(useProjectStore.getState().getProject(project.id)?.chatOverrides).toEqual({ replyLength: 'auto', temperature: 0.9 });
});
