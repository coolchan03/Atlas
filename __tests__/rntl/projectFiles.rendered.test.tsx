/**
 * A project's own files in the library: picking a project shows only the files saved from its chats and its documents;
 * a protected project's files never show in "All files" and show in the project only while it is unlocked; documents open
 * on the project's own document screen (behind its PIN gate), and a new note goes into the project.
 */
const mockGo = jest.fn();
let mockParams: Record<string, unknown> | undefined;
const mockDocs: Record<string, Array<{ id: number; name: string; path: string; size: number }>> = {};
const mockOpenVaults = new Set<string>();
jest.mock('../../src/shell/destinations', () => ({ go: (...a: unknown[]) => mockGo(...a), goTab: jest.fn(), openEmergency: jest.fn() }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true }),
  useRoute: () => ({ params: mockParams }),
  useFocusEffect: jest.fn(),
}));
jest.mock('../../src/services/rag', () => ({
  ragService: { getDocumentsByProject: jest.fn(async (id: string) => mockDocs[id] ?? []) },
}));
jest.mock('../../src/stores/protectedProjectVault', () => ({ protectedVault: { isOpen: (id: string) => mockOpenVaults.has(id) } }));
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { ArtifactsScreen, useLibraryView } from '../../src/screens/ArtifactsScreen';
import { useArtifacts } from '../../src/artifacts/store';
import { useWidgetInstances } from '../../src/widgets/host/instances';
import { useProjectStore } from '../../src/stores/projectStore';
import { useChatStore } from '../../src/stores/chatStore';
import { filesInProject, projectDocRoute, visibleInAllFiles } from '../../src/artifacts/projectFiles';

const art = (id: string, title: string, projectId?: string) => ({
  id, title, format: 'markdown' as const, revisions: [{ id: `${id}-r1`, text: `${title} text`, createdAt: 1 }],
  source: projectId ? { conversationId: `c-${id}`, messageId: `m-${id}`, projectId } : undefined,
});

beforeEach(() => {
  mockGo.mockClear();
  mockParams = undefined;
  mockOpenVaults.clear();
  for (const k of Object.keys(mockDocs)) delete mockDocs[k];
  useLibraryView.setState({ openId: undefined, projectId: undefined });
  useWidgetInstances.setState({ instances: {}, favorites: [], recent: [] });
  useChatStore.setState({ conversations: [] } as never);
  useProjectStore.setState({ projects: [
    { id: 'p-home', name: 'House move', createdAt: '', updatedAt: '' },
    { id: 'p-safe', name: 'Health notes', pinVerifier: 'v', protectedBlob: 'sealed', createdAt: '', updatedAt: '' },
  ] } as never);
  useArtifacts.setState({ artifacts: [
    art('a-loose', 'Shopping list'),
    art('a-home', 'Mover quotes', 'p-home'),
    art('a-safe', 'Clinic letter', 'p-safe'),
  ] });
  mockDocs['p-home'] = [
    { id: 7, name: 'Current Progress.md', path: '/docs/project_p-home/Current Progress.md', size: 40 },
    { id: 8, name: 'Lease.pdf', path: '/docs/Lease.pdf', size: 9000 },
  ];
  mockDocs['p-safe'] = [{ id: -3, name: 'Results.pdf', path: 'vault', size: 10 }];
});

it('keeps protected projects out of all files, and shows a project only its own files', () => {
  const all = useArtifacts.getState().artifacts;
  expect(visibleInAllFiles(all).map((a) => a.id)).toEqual(['a-loose', 'a-home']);
  expect(filesInProject(all, 'p-home').map((a) => a.id)).toEqual(['a-home']);
  expect(filesInProject(all, 'p-safe')).toEqual([]);
  mockOpenVaults.add('p-safe');
  expect(filesInProject(all, 'p-safe').map((a) => a.id)).toEqual(['a-safe']);
});

it('opens text documents on the project document screen, vault files read only, and other files in the preview', () => {
  expect(projectDocRoute('p-home', mockDocs['p-home'][0])).toEqual({ screen: 'ProjectDocument', params: { projectId: 'p-home', docId: 7, name: 'Current Progress.md', readOnly: false } });
  expect(projectDocRoute('p-home', mockDocs['p-home'][1]).screen).toBe('DocumentPreview');
  expect(projectDocRoute('p-safe', mockDocs['p-safe'][0]).params.readOnly).toBe(true);
});

it('picks a project in the library and lists its files and documents', async () => {
  const s = render(<ArtifactsScreen />);
  expect(s.getByTestId('library-item-a-loose')).toBeTruthy();
  expect(s.queryByTestId('library-item-a-safe')).toBeNull();
  fireEvent.press(s.getByTestId('library-project'));
  await act(async () => { fireEvent.press(s.getByTestId('menu-project-p-home')); });
  expect(s.getByTestId('library-item-a-home')).toBeTruthy();
  expect(s.queryByTestId('library-item-a-loose')).toBeNull();
  expect(s.getByTestId('library-project-doc-7')).toBeTruthy();
  fireEvent.press(s.getByTestId('library-project-doc-7'));
  expect(mockGo).toHaveBeenCalledWith('ProjectDocument', { projectId: 'p-home', docId: 7, name: 'Current Progress.md', readOnly: false });
  fireEvent.press(s.getByTestId('library-project-note'));
  expect(mockGo).toHaveBeenLastCalledWith('ProjectDocument', { projectId: 'p-home' });
  expect(s.queryByTestId('library-import')).toBeNull();
  fireEvent.press(s.getByTestId('library-project'));
  await act(async () => { fireEvent.press(s.getByTestId('menu-project-all')); });
  expect(s.getByTestId('library-item-a-loose')).toBeTruthy();
});

it('shows nothing from a locked protected project, and its files once it is unlocked', async () => {
  mockParams = { projectId: 'p-safe' };
  const s = render(<ArtifactsScreen />);
  await act(async () => undefined);
  expect(s.getByTestId('library-project-locked')).toBeTruthy();
  expect(s.queryByTestId('library-item-a-safe')).toBeNull();
  expect(s.queryByTestId('library-project-doc--3')).toBeNull();
  fireEvent.press(s.getByTestId('library-project-unlock'));
  expect(mockGo).toHaveBeenCalledWith('ProjectDetail', { projectId: 'p-safe' });

  mockOpenVaults.add('p-safe');
  const s2 = render(<ArtifactsScreen />);
  await act(async () => undefined);
  expect(s2.getByTestId('library-item-a-safe')).toBeTruthy();
  expect(s2.getByTestId('library-project-doc--3')).toBeTruthy();
});
