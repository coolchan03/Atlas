/**
 * On a phone the tab top bar already clears the status bar. Tab pages add no second top inset, and the Tools tab
 * hides the library's own "Tools" header so the page has one header, not two. Wider windows keep their own inset.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { resetStores } from '../../utils/testHelpers';

const mockShell = { kind: 'phone' as 'phone' | 'rail' | 'sidebar' };

jest.mock('../../../src/design/useShellNav', () => ({ useShellNav: () => ({ kind: mockShell.kind, nav: mockShell.kind === 'phone' ? 'bottom' : 'rail', destinations: ['chats', 'projects', 'tools', 'more', 'agents'] }) }));
jest.mock('../../../src/design/useShell', () => ({ useShell: () => jest.requireActual('../../../src/design/shell').planShell({ width: 390, height: 844, target: 'android' }) }));
jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, setOptions: jest.fn(), addListener: jest.fn(() => jest.fn()) }),
    useRoute: () => ({ params: {} }),
    useFocusEffect: jest.fn(),
    useIsFocused: () => true,
  };
});
jest.mock('../../../src/screens/ProjectsScreen', () => {
  const { Text, View } = require('react-native');
  return { ProjectsScreen: ({ headerAccessory }: any) => <View><Text>projects-list</Text>{headerAccessory}</View> };
});

import '../../../src/widgets/host/builtin';
import { ToolsTabScreen } from '../../../src/phone/ToolsTabScreen';
import { WorkspaceScreen } from '../../../src/screens/WorkspaceScreen';

beforeEach(() => { resetStores(); mockShell.kind = 'phone'; });

describe('phone tab pages under the top bar', () => {
  it('the Tools tab adds no top inset and no second Tools header', () => {
    const view = render(<ToolsTabScreen />);
    expect(view.UNSAFE_getByType(SafeAreaView).props.edges).toEqual([]);
    expect(view.queryByLabelText('Back')).toBeNull();
  });

  it('the Tools library keeps its own header and top inset outside the phone tab', () => {
    mockShell.kind = 'rail';
    const view = render(<ToolsTabScreen />);
    expect(view.UNSAFE_getByType(SafeAreaView).props.edges).toEqual(['top']);
    expect(view.getByLabelText('Back')).toBeTruthy();
  });

  it('the Projects page adds no top inset on a phone and has no Open artifacts or Organize workspace files rows', () => {
    const view = render(<WorkspaceScreen />);
    expect(view.UNSAFE_getByType(SafeAreaView).props.edges).toEqual([]);
    expect(view.queryByText('Open artifacts')).toBeNull();
    expect(view.queryByText('Organize workspace files')).toBeNull();
  });

  it('the Projects page keeps its own top inset on a wide window', () => {
    mockShell.kind = 'rail';
    const view = render(<WorkspaceScreen />);
    expect(view.UNSAFE_getByType(SafeAreaView).props.edges).toEqual(['top']);
  });
});
