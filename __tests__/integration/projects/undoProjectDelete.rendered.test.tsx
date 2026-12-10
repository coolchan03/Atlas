/** Deleting a project shows an Undo bar, and Undo brings back the project, its folders and the chats filed in it. Real stores and bar. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }) }));

it('shows Undo after a project is deleted, and Undo restores the project, its folder and its chats', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { useProjectStore } = require('../../../src/stores/projectStore');
  const { useChatStore } = require('../../../src/stores/chatStore');
  const { UndoBar } = require('../../../src/chats/UndoBar');
  const { deleteProjectWithUndo } = require('../../../src/projects/undoProjectDelete');

  useProjectStore.setState({ projects: [] });
  const folder = useProjectStore.getState().createProject({ name: 'CPA Study', description: '', systemPrompt: '' });
  const far = useProjectStore.getState().createProject({ name: 'FAR', description: '', systemPrompt: '', parentId: folder.id });
  useChatStore.setState({ conversations: [{ id: 'exam-notes', title: 'Exam notes', messages: [], projectId: folder.id, createdAt: 1, updatedAt: 1 }] as any });

  const view = rtl.render(React.createElement(UndoBar));
  rtl.act(() => deleteProjectWithUndo(folder.id));
  expect(useProjectStore.getState().projects.map((p: { id: string }) => p.id)).not.toContain(folder.id);
  expect(view.getByText('Project "CPA Study" deleted')).toBeTruthy();

  rtl.fireEvent.press(view.getByTestId('undo-project'));
  const restored = useProjectStore.getState().projects;
  expect(restored.find((p: { id: string }) => p.id === folder.id)).toBeTruthy();
  expect(restored.find((p: { id: string }) => p.id === far.id)?.parentId).toBe(folder.id);
  expect(useChatStore.getState().conversations.find((c: { id: string }) => c.id === 'exam-notes')?.projectId).toBe(folder.id);
  expect(view.queryByTestId('undo-project-bar')).toBeNull();
});
