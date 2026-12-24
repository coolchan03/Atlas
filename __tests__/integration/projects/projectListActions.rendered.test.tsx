/** Projects list: chosen icons, folder icons, swipe archive/unarchive and the archive view. Real stores. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: (global as any).__navigate, push: jest.fn(), goBack: jest.fn() }),
  useIsFocused: () => true,
}));

it('shows chosen project icons and folder icons, archives by swipe, and shows archived projects in their own view', () => {
  installNativeBoundary({ fs: true });
  (global as any).__navigate = jest.fn();
  const rtl = requireRTL();
  const React = require('react');
  const { useProjectStore } = require('../../../src/stores/projectStore');
  const { ProjectsScreen } = require('../../../src/screens/ProjectsScreen');
  useProjectStore.setState({ projects: [] });
  const store = useProjectStore.getState();
  const folder = store.createProject({ name: 'Writing Helper', description: '', systemPrompt: '' });
  const book = store.createProject({ name: 'The Lighthouse', description: 'A story', systemPrompt: '', iconName: 'book' });
  const old = store.createProject({ name: 'Old Project', description: '', systemPrompt: '' });
  store.createProject({ name: 'Inside', description: '', systemPrompt: '', parentId: folder.id });
  store.updateProject(old.id, { isArchived: true });

  const view = rtl.render(React.createElement(ProjectsScreen));
  expect(view.getByTestId(`project-icon-${book.id}`)).toBeTruthy();
  expect(view.getByTestId(`project-icon-${folder.id}`)).toBeTruthy(); // folder fallback icon
  expect(view.queryByText('Old Project')).toBeNull(); // archived projects are out of the current list
  expect(view.getByTestId(`swipe-project-delete-${book.id}`)).toBeTruthy();

  rtl.fireEvent.press(view.getByTestId(`swipe-project-archive-${book.id}`));
  expect(useProjectStore.getState().projects.find((p: any) => p.id === book.id).isArchived).toBe(true);
  expect(view.queryByText('The Lighthouse')).toBeNull();

  rtl.fireEvent.press(view.getByTestId('projects-archived-toggle'));
  expect(view.getByText('Old Project')).toBeTruthy();
  expect(view.getByText('The Lighthouse')).toBeTruthy();
  expect(view.getByTestId(`swipe-project-archive-${old.id}`)).toBeTruthy();
  rtl.fireEvent.press(view.getByTestId(`swipe-project-archive-${old.id}`));
  expect(useProjectStore.getState().projects.find((p: any) => p.id === old.id).isArchived).toBe(false);
  expect(view.queryByText('Old Project')).toBeNull();
  view.unmount();
});
