import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { ShortcutsList } from '../../../src/navigation/ShortcutsList';
import { useShortcutsListOpen } from '../../../src/navigation/commandPaletteOpen';
import { ACTION_HANDLERS } from '../../../src/navigation/shortcutActions';
import { navigationRef } from '../../../src/utils/navigationRef';

jest.mock('../../../src/utils/navigationRef', () => ({
  navigationRef: { isReady: jest.fn(() => true), navigate: jest.fn(), canGoBack: jest.fn(() => true), goBack: jest.fn() },
}));
jest.mock('../../../src/platform/featureSupport', () => ({
  ...jest.requireActual('../../../src/platform/featureSupport'),
  isScreenShown: jest.fn(() => true),
}));

describe('ShortcutsList', () => {
  afterEach(() => act(() => useShortcutsListOpen.getState().setOpen(false)));

  it('opens on Ctrl+/ and lists the app-wide and screen keys, then closes', () => {
    act(() => ACTION_HANDLERS.showShortcuts!());
    const { getByTestId, getByText } = render(<ShortcutsList />);
    expect(getByTestId('shortcut-mod+/')).toBeTruthy();
    expect(getByText('Ctrl+Shift+A')).toBeTruthy();
    expect(getByText('Switch between SQL and Ask AI')).toBeTruthy();
    expect(getByText('Send the message')).toBeTruthy();
    fireEvent.press(getByTestId('shortcuts-close'));
    expect(useShortcutsListOpen.getState().open).toBe(false);
  });

  it('the screen keys go to their screens', () => {
    ACTION_HANDLERS.goChats!();
    expect(navigationRef.navigate).toHaveBeenCalledWith('Main', { screen: 'ChatsTab' });
    ACTION_HANDLERS.openDatabase!();
    expect(navigationRef.navigate).toHaveBeenCalledWith('Database');
    ACTION_HANDLERS.goBack!();
    expect(navigationRef.goBack).toHaveBeenCalled();
  });
});
