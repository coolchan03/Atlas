import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { ShortcutsList } from '../../../src/navigation/ShortcutsList';
import { useShortcutsListOpen } from '../../../src/navigation/commandPaletteOpen';
import { ACTION_HANDLERS } from '../../../src/navigation/shortcutActions';
import { navigationRef } from '../../../src/utils/navigationRef';

jest.mock('../../../src/utils/navigationRef', () => ({
  navigationRef: { isReady: jest.fn(() => true), navigate: jest.fn(), canGoBack: jest.fn(() => true), goBack: jest.fn() },
}));

describe('ShortcutsList', () => {
  beforeEach(() => {
    // The database shortcut belongs to the Windows app, so this test runs with the desktop bridge present.
    (globalThis as { atlasHost?: unknown }).atlasHost = { db: { query: jest.fn() } };
    (navigationRef.navigate as jest.Mock).mockClear();
  });
  afterEach(() => {
    act(() => useShortcutsListOpen.getState().setOpen(false));
    delete (globalThis as { atlasHost?: unknown }).atlasHost;
  });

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

  it('the screen keys go to their screens', async () => {
    ACTION_HANDLERS.goChats!();
    expect(navigationRef.navigate).toHaveBeenCalledWith('Main', { screen: 'ChatsTab' });
    ACTION_HANDLERS.openDatabase!();
    await waitFor(() => expect(navigationRef.navigate).toHaveBeenCalledWith('Database'));
    ACTION_HANDLERS.goBack!();
    expect(navigationRef.goBack).toHaveBeenCalled();
  });
});
