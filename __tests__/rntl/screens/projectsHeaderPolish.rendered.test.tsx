/** Projects: the desktop header title is marked as a screen header. */
import React from 'react';
import { render } from '@testing-library/react-native';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn(), addListener: jest.fn(() => jest.fn()) }),
}));
jest.mock('../../../src/design/useShellNav', () => ({
  useShellNav: () => ({ kind: 'desktop', nav: 'rail', destinations: [] }),
}));
jest.mock('../../../src/components/AnimatedEntry', () => ({ AnimatedEntry: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('../../../src/components/AnimatedListItem', () => {
  const { TouchableOpacity } = require('react-native');
  return { AnimatedListItem: ({ children, onPress, style, testID }: any) => <TouchableOpacity style={style} onPress={onPress} testID={testID}>{children}</TouchableOpacity> };
});
jest.mock('../../../src/components/CustomAlert', () => ({
  CustomAlert: () => null,
  showAlert: () => ({ visible: true, title: '', message: '', buttons: [] }),
  hideAlert: () => ({ visible: false, title: '', message: '', buttons: [] }),
  initialAlertState: { visible: false, title: '', message: '', buttons: [] },
}));
jest.mock('../../../src/hooks/useFocusTrigger', () => ({ useFocusTrigger: () => 0 }));

import { ProjectsScreen } from '../../../src/screens/ProjectsScreen';

it('marks the desktop Projects title as a header', () => {
  const view = render(<ProjectsScreen />);
  expect(view.getByText('Projects').props.accessibilityRole).toBe('header');
});
