/**
 * A folder on the Projects screen can be opened to show the projects inside it, and the projects inside are visible.
 */
import React from 'react';
import { render, fireEvent, screen } from '@testing-library/react-native';
import { ProjectsScreen } from '../../../src/screens/ProjectsScreen';
import { useProjectStore } from '../../../src/stores/projectStore';
import { resetStores } from '../../utils/testHelpers';
import { createProject } from '../../utils/factories';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn(), addListener: jest.fn(() => jest.fn()) }),
  useRoute: () => ({ params: {} }),
  useFocusEffect: jest.fn(),
  useIsFocused: () => true,
}));
jest.mock('../../../src/hooks/useFocusTrigger', () => ({ useFocusTrigger: () => 0 }));

beforeEach(() => resetStores());

it('opens a folder to show the projects inside it, such as a client', () => {
  const folder = createProject({ id: 'biz', name: 'Acme business' });
  const client = { ...createProject({ id: 'c1', name: 'Client: Jo Plumbing' }), parentId: 'biz' };
  useProjectStore.setState({ projects: [folder, client] as any });
  render(<ProjectsScreen />);
  expect(screen.queryByText('Client: Jo Plumbing')).toBeNull();
  fireEvent.press(screen.getByTestId('toggle-folder-biz'));
  expect(screen.getByText('Client: Jo Plumbing')).toBeTruthy();
});
