/**
 * Creating a writing or therapy project from the project form writes that kind's setup files into the project's documents.
 */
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

const createNamed = (typeId: string, name: string) => {
  const screen = render(<ProjectEditScreen />);
  fireEvent.press(screen.getByTestId(`project-type-${typeId}`));
  fireEvent.changeText(screen.getByPlaceholderText('e.g., Spanish Learning, Code Review'), name);
  fireEvent.press(screen.getByText('Save'));
  return useProjectStore.getState().projects.find((p) => p.name === name)!;
};

beforeEach(() => {
  mockNav.goBack.mockClear();
  (RNFS.writeFile as jest.Mock).mockClear();
  mockIndexDocument.mockClear();
});

it('writes the story bible and running summary when a writing project is created', async () => {
  const made = createNamed('writing', 'Night Ferry');
  expect(made.kind).toBe('writing');

  await waitFor(() => expect(RNFS.writeFile).toHaveBeenCalledTimes(3));
  const written = (RNFS.writeFile as jest.Mock).mock.calls.map((c) => c[0] as string);
  expect(written).toEqual([
    expect.stringMatching(new RegExp(`project_${made.id}/Story bible\\.md$`)),
    expect.stringMatching(new RegExp(`project_${made.id}/Running summary\\.md$`)),
    expect.stringMatching(new RegExp(`project_${made.id}/Book so far\\.md$`)),
  ]);
  expect((RNFS.writeFile as jest.Mock).mock.calls[0][1]).toContain('# Story bible');
  await waitFor(() => expect(mockIndexDocument).toHaveBeenCalledTimes(3));
  expect(mockIndexDocument).toHaveBeenCalledWith(expect.objectContaining({ projectId: made.id, fileName: 'Story bible.md' }));
});

it('writes the session rules file when a therapy project is created', async () => {
  const made = createNamed('therapy', 'Sunday Notes');
  expect(made.kind).toBe('therapy');

  await waitFor(() => expect(RNFS.writeFile).toHaveBeenCalledTimes(1));
  expect((RNFS.writeFile as jest.Mock).mock.calls[0][0]).toMatch(new RegExp(`project_${made.id}/Session rules\\.md$`));
});

it('writes no setup files for a general project', async () => {
  createNamed('general', 'Plain Notes');
  await Promise.resolve();
  expect(RNFS.writeFile).not.toHaveBeenCalled();
});
