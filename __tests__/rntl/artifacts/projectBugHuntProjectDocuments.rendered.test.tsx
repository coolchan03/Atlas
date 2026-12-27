/** Switching the project picked in the library never shows the previous project's documents while the new list loads. */
import React from 'react';
import { act, render, waitFor } from '@testing-library/react-native';

const mockLoad = jest.fn();

jest.mock('@react-navigation/native', () => ({ useFocusEffect: jest.fn() }));
jest.mock('../../../src/theme', () => ({
  useTheme: () => ({ colors: { text: '#000', textSecondary: '#444', textMuted: '#777', error: '#b00', border: '#ccc', surface: '#fff', primary: '#06c' } }),
}));
jest.mock('react-native-vector-icons/Feather', () => {
  const { Text } = require('react-native');
  return ({ name }: { name: string }) => <Text>{name}</Text>;
});
jest.mock('../../../src/artifacts/projectFiles', () => ({
  isProjectLocked: () => false,
  isProtectedProject: () => false,
  loadProjectDocs: (id: string) => mockLoad(id),
  projectById: () => undefined,
  projectDocRoute: () => ({ screen: 'ProjectDocument', params: {} }),
}));
jest.mock('../../../src/shell/destinations', () => ({ go: jest.fn() }));

import { ProjectDocuments } from '../../../src/artifacts/editors/ProjectFilesSection';

it('clears the previous project documents when the picked project changes', async () => {
  let resolveA!: (docs: unknown[]) => void;
  let resolveB!: (docs: unknown[]) => void;
  mockLoad.mockImplementation((id: string) => new Promise((resolve) => {
    if (id === 'a') resolveA = resolve;
    else resolveB = resolve;
  }));

  const view = render(<ProjectDocuments projectId="a" />);
  await act(async () => { resolveA([{ id: 1, name: 'A notes.md', path: '', size: 1 }]); });
  await waitFor(() => expect(view.getByText('A notes.md')).toBeTruthy());

  view.rerender(<ProjectDocuments projectId="b" />);
  expect(view.queryByText('A notes.md')).toBeNull();

  await act(async () => { resolveB([{ id: 2, name: 'B notes.md', path: '', size: 1 }]); });
  await waitFor(() => expect(view.getByText('B notes.md')).toBeTruthy());
});
