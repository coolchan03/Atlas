/** A new project stays saved when its setup files fail, and Retry setup never creates a second project (audit finding 26). */
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import RNFS from 'react-native-fs';

const mockNav = { navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn(), addListener: jest.fn(() => jest.fn()) };
const mockIndexDocument = jest.fn((_params: unknown) => Promise.resolve());

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNav,
  useRoute: () => ({ params: {} }),
  useFocusEffect: jest.fn(),
  useIsFocused: () => true,
}));
jest.mock('../../../src/services/rag', () => ({
  ragService: { indexDocument: (params: unknown) => mockIndexDocument(params) },
}));

import { ProjectEditScreen } from '../../../src/screens/ProjectEditScreen';
import { useProjectStore } from '../../../src/stores/projectStore';

beforeEach(() => {
  mockNav.goBack.mockClear();
  (RNFS.writeFile as jest.Mock).mockReset();
  (RNFS.writeFile as jest.Mock).mockResolvedValue(undefined);
  (RNFS.mkdir as jest.Mock).mockResolvedValue(undefined);
  mockIndexDocument.mockClear();
});

it('keeps the saved project, shows Retry setup, and retries without making a duplicate', async () => {
  (RNFS.writeFile as jest.Mock).mockRejectedValueOnce(new Error('project folder unavailable'));
  const screen = render(<ProjectEditScreen />);
  fireEvent.press(screen.getByTestId('project-type-writing'));
  fireEvent.changeText(screen.getByPlaceholderText('e.g., Spanish Learning, Code Review'), 'Night Ferry');
  fireEvent.press(screen.getByText('Save'));

  await waitFor(() => expect(screen.getByTestId('project-setup-error')).toBeTruthy());
  expect(screen.getByTestId('project-setup-error')).toHaveTextContent(/folder unavailable/);
  expect(screen.getByTestId('project-retry-setup')).toBeTruthy();
  expect(mockNav.goBack).not.toHaveBeenCalled();

  const created = useProjectStore.getState().projects.filter((p) => p.name === 'Night Ferry');
  expect(created).toHaveLength(1);
  expect(created[0].kind).toBe('writing');
  expect((RNFS.writeFile as jest.Mock).mock.calls).toHaveLength(1);

  fireEvent.press(screen.getByTestId('project-retry-setup'));
  await waitFor(() => expect(mockNav.goBack).toHaveBeenCalled());
  expect(useProjectStore.getState().projects.filter((p) => p.name === 'Night Ferry')).toHaveLength(1);
  expect((RNFS.writeFile as jest.Mock).mock.calls).toHaveLength(4); // 1 failed + 3 setup files on the retry
  expect(screen.queryByTestId('project-setup-error')).toBeNull();
});

it('also retries from the header Save button without creating another project', async () => {
  (RNFS.writeFile as jest.Mock).mockRejectedValueOnce(new Error('folder unavailable'));
  const screen = render(<ProjectEditScreen />);
  fireEvent.press(screen.getByTestId('project-type-therapy'));
  fireEvent.changeText(screen.getByPlaceholderText('e.g., Spanish Learning, Code Review'), 'Sunday Notes');
  fireEvent.press(screen.getByText('Save'));
  await waitFor(() => expect(screen.getByTestId('project-setup-error')).toBeTruthy());

  fireEvent.press(screen.getByText('Save'));
  await waitFor(() => expect(mockNav.goBack).toHaveBeenCalled());
  expect(useProjectStore.getState().projects.filter((p) => p.name === 'Sunday Notes')).toHaveLength(1);
});
