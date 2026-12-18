/** The Projects list beside its preview follows the room the screen really has, not the window: a narrow split pane shows the list alone. */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), push: jest.fn(), goBack: jest.fn() }), useIsFocused: () => true }));

it('shows the preview beside the list only when the screen has room for both', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { useProjectStore } = require('../../src/stores/projectStore');
  const { ProjectsScreen } = require('../../src/screens/ProjectsScreen');
  useProjectStore.setState({ projects: [] });
  useProjectStore.getState().createProject({ name: 'Cooking', description: '', systemPrompt: '' });
  const view = rtl.render(React.createElement(ProjectsScreen));
  const body = view.getByTestId('projects-body');

  rtl.fireEvent(body, 'layout', { nativeEvent: { layout: { width: 500 } } }); // a narrow pane: list only
  expect(view.queryByTestId('project-preview-empty')).toBeNull();
  expect(view.getByText('Cooking')).toBeTruthy();

  rtl.fireEvent(view.getByTestId('projects-body'), 'layout', { nativeEvent: { layout: { width: 1200 } } }); // room for both
  expect(view.getByTestId('project-preview-empty')).toBeTruthy();
});
