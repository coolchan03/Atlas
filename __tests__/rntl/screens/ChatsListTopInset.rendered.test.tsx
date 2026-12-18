/**
 * On a phone the Chats tab sits under the Atlantis top bar, which already clears the status bar.
 * The Chats screen must not add a second top inset (that was the empty band above the Chats title row).
 * On a wide window there is no tab bar, so the screen keeps its own top inset.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { resetStores } from '../../utils/testHelpers';

const mockShell = { kind: 'phone' as 'phone' | 'rail' | 'sidebar' };
jest.mock('../../../src/design/useShellNav', () => ({
  useShellNav: () => mockShell,
}));
jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn(), addListener: jest.fn(() => jest.fn()) }),
    useFocusEffect: jest.fn(),
    useIsFocused: () => true,
  };
});

import { ChatsListScreen } from '../../../src/screens/ChatsListScreen';

describe('Chats screen top inset', () => {
  beforeEach(() => resetStores());

  it('adds no top inset under the phone top bar', () => {
    mockShell.kind = 'phone';
    const screen = render(<ChatsListScreen />);
    expect(screen.UNSAFE_getByType(SafeAreaView).props.edges).toEqual([]);
  });

  it('keeps its own top inset on a wide window with no tab bar', () => {
    mockShell.kind = 'rail';
    const screen = render(<ChatsListScreen />);
    expect(screen.UNSAFE_getByType(SafeAreaView).props.edges).toEqual(['top']);
  });
});
