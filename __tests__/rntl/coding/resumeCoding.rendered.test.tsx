/**
 * Resuming an unfinished coding project: the Resume coding button reads the files and saved notes, opens a coding chat named for the
 * project, and says what it found. Fakes only the device file system.
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import RNFS from 'react-native-fs';
import { ProjectActionsSection } from '../../../src/screens/ProjectActionsSection';
import { resumeBriefFor } from '../../../src/coding/resumeCodingProject';
import { findTodos, buildResumeBrief } from '../../../src/coding/resumeBrief';
import { useChatStore } from '../../../src/stores/chatStore';
import { useAppStore } from '../../../src/stores/appStore';
import { useProjectStore } from '../../../src/stores/projectStore';
import * as DT from '../../../src/atlasTools/deviceTools';

jest.mock('../../../src/atlasTools/deviceTools', () => ({ workspaceDir: jest.fn(async () => '/ws'), readFile: jest.fn() }));

// The device's folder: one code file, and the project's saved coding notes.
const FILES: Record<string, string> = {
  '/ws/app.ts': 'export function save() {}\n// TODO: validate the name',
  CODING_MEMORY_app: '- the list lives in storage\n',
};

beforeEach(() => {
  jest.clearAllMocks();
  (RNFS.readDir as jest.Mock).mockResolvedValue([{ name: 'app.ts', path: '/ws/app.ts', isDirectory: () => false, isFile: () => true }]);
  (RNFS.readFile as jest.Mock).mockImplementation(async (path: string) => FILES[path] ?? '');
  (DT.readFile as jest.Mock).mockImplementation(async (path: string) => (path === 'CODING_MEMORY_app.md' ? FILES.CODING_MEMORY_app : 'File not found'));
  useChatStore.setState({ conversations: [] });
  useAppStore.setState({ activeModelId: 'model-1' } as never);
  useProjectStore.setState({ projects: [{ id: 'app', name: 'Recipe app' }] as never });
});

it('finds TODO and FIXME comments with their file and line', () => {
  const todos = findTodos([{ path: 'src/a.ts', text: 'const a = 1;\n// TODO: add the save button\nlet b;\n# FIXME crashes on empty list' }, { path: 'b.py', text: '# todo - handle errors' }]);
  expect(todos).toEqual([
    { path: 'src/a.ts', line: 2, text: 'add the save button' },
    { path: 'src/a.ts', line: 4, text: 'crashes on empty list' },
    { path: 'b.py', line: 1, text: 'handle errors' },
  ]);
  expect(buildResumeBrief({ projectName: 'X', fileMap: '', notes: '', todos: [], fileCount: 0 })).toContain('no code files yet');
});

it('reads the saved files, notes and TODOs into one brief', async () => {
  const brief = await resumeBriefFor('app', 'Recipe app');
  expect(brief).toContain('Resume work on the project "Recipe app"');
  expect(brief).toContain('save');
  expect(brief).toContain('the list lives in storage');
  expect(brief).toContain('app.ts:2 validate the name');
});

it('opens a coding chat for the project when Resume coding is pressed, and says so in place', async () => {
  const screen = render(<ProjectActionsSection projectId="app" />);
  fireEvent.press(screen.getByTestId('project-action-resume'));
  await waitFor(() => expect(screen.getByText(/Opened a coding chat for "Recipe app"/)).toBeTruthy());
  const chat = useChatStore.getState().conversations[0];
  expect(chat).toMatchObject({ title: 'Resume: Recipe app', projectId: 'app', kind: 'coding' });
});

it('tells the person to pick a model first when none is selected', async () => {
  useAppStore.setState({ activeModelId: null } as never);
  const screen = render(<ProjectActionsSection projectId="app" />);
  fireEvent.press(screen.getByTestId('project-action-resume'));
  await waitFor(() => expect(screen.getByText('Pick a model first, then resume the work.')).toBeTruthy());
  expect(useChatStore.getState().conversations).toHaveLength(0);
});
