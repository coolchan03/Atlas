/**
 * On the project screen, a snapshot can be saved and then restored from the Snapshots section.
 * The phone's file system is the device boundary (an in-memory map); the snapshot service and the stores are real.
 */
import React from 'react';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();

jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack, setOptions: jest.fn(), addListener: jest.fn(() => jest.fn()) }),
    useRoute: () => ({ params: { projectId: 'snap-project' } }),
    useFocusEffect: jest.fn(),
    useIsFocused: () => true,
  };
});

const mockFiles = new Map<string, string>();

jest.mock('react-native-fs', () => {
  const fs: Record<string, unknown> = {
    DocumentDirectoryPath: '/docs',
    exists: async (p: string) => mockFiles.has(p) || Array.from(mockFiles.keys()).some((k) => k.startsWith(`${p}/`)),
    mkdir: async () => undefined,
    writeFile: async (p: string, d: string) => { mockFiles.set(p, d); },
    readFile: async (p: string) => {
      if (!mockFiles.has(p)) throw new Error('Missing file');
      return mockFiles.get(p);
    },
    unlink: async (p: string) => { mockFiles.delete(p); },
    readDir: async (dir: string) => Array.from(mockFiles.keys())
      .filter((k) => k.startsWith(`${dir}/`))
      .map((k) => ({ name: k.slice(dir.length + 1), path: k, isFile: () => true })),
  };
  return fs;
});

beforeEach(() => { mockFiles.clear(); });

it('saves a snapshot and restores it from the project screen', async () => {
  const { useProjectStore } = require('../../../src/stores/projectStore');
  useProjectStore.setState({
    projects: [{ id: 'snap-project', name: 'Novel', description: '', systemPrompt: '', icon: '#1D4ED8', createdAt: '2026-01-01', updatedAt: '2026-01-01' }],
  });
  const { ProjectDetailScreen } = require('../../../src/screens/ProjectDetailScreen');

  const screen = render(<ProjectDetailScreen />);

  await act(async () => { fireEvent.press(screen.getByTestId('project-snapshot-save')); });
  await waitFor(() => expect(screen.getByText('Snapshot saved')).toBeTruthy());
  fireEvent.press(screen.getByText('OK'));

  await waitFor(() => expect(screen.getAllByTestId(/^project-snapshot-restore-/)).toHaveLength(1));
  const restoreButton = screen.getAllByTestId(/^project-snapshot-restore-/)[0];
  fireEvent.press(restoreButton);

  await waitFor(() => expect(screen.getByText('Restore snapshot')).toBeTruthy());
  const confirm = screen.getAllByText('Restore');
  await act(async () => { fireEvent.press(confirm[confirm.length - 1]); });
  await waitFor(() => expect(screen.getByText('Restored')).toBeTruthy());
});
