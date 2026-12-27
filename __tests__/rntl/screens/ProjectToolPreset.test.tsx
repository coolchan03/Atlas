/** The project edit screen saves the tool preset on a new project and when editing an existing one. */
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

it('defaults a new project to act with approval, and saves read only when chosen', () => {
  const view = render(<ProjectEditScreen />);
  expect(view.getByTestId('project-preset-act').props.accessibilityState.selected).toBe(true);
  fireEvent.press(view.getByTestId('project-preset-read'));
  expect(view.getByTestId('project-preset-read').props.accessibilityState.selected).toBe(true);
  expect(view.getByTestId('project-preset-description').props.children).toMatch(/cannot change files or send/);
  fireEvent.changeText(view.getByPlaceholderText('e.g., Spanish Learning, Code Review'), 'Quiet research');
  fireEvent.press(view.getByText('Save'));
  const made = useProjectStore.getState().projects.find((p) => p.name === 'Quiet research')!;
  expect(made.toolPreset).toBe('read');
});

it('loads the saved preset when editing and saves a change to draft only', async () => {
  const project = useProjectStore.getState().createProject({ name: 'Letters', description: '', systemPrompt: '' });
  expect(project.toolPreset).toBe('act');
  mockParams = { projectId: project.id };
  const view = render(<ProjectEditScreen />);
  await waitFor(() => expect(view.getByTestId('project-preset-act').props.accessibilityState.selected).toBe(true));
  fireEvent.press(view.getByTestId('project-preset-draft'));
  expect(view.getByTestId('project-preset-description').props.children).toMatch(/cannot send anything/);
  fireEvent.press(view.getByText('Save'));
  expect(useProjectStore.getState().getProject(project.id)?.toolPreset).toBe('draft');
});
