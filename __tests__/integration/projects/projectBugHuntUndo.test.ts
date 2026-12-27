/**
 * Deleting a project with Undo keeps the previous pending deletion recoverable when the new deletion is refused
 * (a locked protected project cannot be deleted).
 */
const mockProjects: Array<{ id: string; name: string; pinVerifier?: string }> = [];
const mockChats: Array<{ id: string; projectId?: string }> = [];
const mockDeleteDocs = jest.fn(async () => undefined);

jest.mock('../../../src/services/rag', () => ({
  ragService: { deleteProjectDocuments: (...args: unknown[]) => mockDeleteDocs(...(args as [])) },
}));
jest.mock('../../../src/stores/projectStore', () => ({
  useProjectStore: {
    getState: () => ({
      projects: mockProjects,
      getProject: (id: string) => mockProjects.find((p) => p.id === id),
      deleteProject: (id: string) => {
        const project = mockProjects.find((p) => p.id === id);
        if (project?.pinVerifier) throw new Error('Unlock this protected project before deleting it.');
        const index = mockProjects.findIndex((p) => p.id === id);
        if (index >= 0) mockProjects.splice(index, 1);
      },
      restoreProject: (project: { id: string; name: string; pinVerifier?: string }) => {
        mockProjects.splice(0, mockProjects.length, ...mockProjects.filter((p) => p.id !== project.id), project);
      },
    }),
  },
}));
jest.mock('../../../src/stores/chatStore', () => ({
  useChatStore: {
    getState: () => ({
      conversations: mockChats,
      setConversationProject: (id: string, projectId: string) => {
        const chat = mockChats.find((c) => c.id === id);
        if (chat) chat.projectId = projectId;
      },
    }),
  },
}));

import { deleteProjectWithUndo, undoDeleteProject, undoableProjectName, settleProjectDelete } from '../../../src/projects/undoProjectDelete';

beforeEach(() => {
  jest.clearAllMocks();
  settleProjectDelete();
  mockProjects.splice(0, mockProjects.length, { id: 'first', name: 'First project' }, { id: 'locked', name: 'Locked project', pinVerifier: 'verifier' });
  mockChats.splice(0, mockChats.length);
});

it('keeps the previous deletion undoable when a locked protected project cannot be deleted', () => {
  deleteProjectWithUndo('first');
  expect(undoableProjectName()).toBe('First project');

  expect(() => deleteProjectWithUndo('locked')).toThrow(/Unlock/);
  expect(undoableProjectName()).toBe('First project');
  expect(mockDeleteDocs).not.toHaveBeenCalled();
  expect(mockProjects.find((p) => p.id === 'locked')).toBeTruthy();

  undoDeleteProject();
  expect(mockProjects.find((p) => p.id === 'first')).toBeTruthy();
  expect(undoableProjectName()).toBeNull();
});
