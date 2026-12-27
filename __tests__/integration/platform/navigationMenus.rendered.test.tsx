/** Menus follow live readiness (audit A01): the database shortcut is absent on Android and shown on Windows. */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { ShortcutsList } from '../../../src/navigation/ShortcutsList';
import { useShortcutsListOpen } from '../../../src/navigation/commandPaletteOpen';
import { ACTION_HANDLERS } from '../../../src/navigation/shortcutActions';
import { EmergencyShortcut } from '../../../src/shell/EmergencyShortcut';
import { navigationRef } from '../../../src/utils/navigationRef';

jest.mock('../../../src/utils/navigationRef', () => ({
  navigationRef: { isReady: jest.fn(() => true), navigate: jest.fn(), canGoBack: jest.fn(() => true), goBack: jest.fn() },
}));

const renderShortcuts = () => {
  act(() => useShortcutsListOpen.getState().setOpen(true));
  return render(<ShortcutsList />);
};

beforeEach(() => {
  delete (globalThis as { atlasHost?: unknown }).atlasHost;
  (navigationRef.navigate as jest.Mock).mockClear();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

afterEach(() => {
  act(() => useShortcutsListOpen.getState().setOpen(false));
  delete (globalThis as { atlasHost?: unknown }).atlasHost;
  jest.restoreAllMocks();
});

it('hides the Windows-only database shortcut on Android and refuses to open it', async () => {
  const view = renderShortcuts();
  expect(view.queryByText('Switch between SQL and Ask AI')).toBeNull();
  ACTION_HANDLERS.openDatabase!();
  await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('Cannot open Database', expect.stringMatching(/Windows app/)));
  expect(navigationRef.navigate).not.toHaveBeenCalled();
});

it('shows the database shortcut on Windows and opens it after the live check', async () => {
  (globalThis as { atlasHost?: unknown }).atlasHost = { db: { query: jest.fn() } };
  const view = renderShortcuts();
  expect(view.getByText('Switch between SQL and Ask AI')).toBeTruthy();
  ACTION_HANDLERS.openDatabase!();
  await waitFor(() => expect(navigationRef.navigate).toHaveBeenCalledWith('Database'));
});

it('shows the emergency shortcut only when its screen can open', () => {
  const web = render(<EmergencyShortcut />);
  expect(web.queryByTestId('emergency-shortcut')).toBeTruthy();
  web.unmount();
  (globalThis as { atlasHost?: unknown }).atlasHost = {};
  const windows = render(<EmergencyShortcut />);
  expect(windows.queryByTestId('emergency-shortcut')).toBeNull();
});

it('does not replace the screen with a broken shortcut entry', () => {
  const view = renderShortcuts();
  expect(view.queryByTestId('shortcut-escape')).toBeTruthy();
  fireEvent.press(view.getByTestId('shortcuts-close'));
  expect(useShortcutsListOpen.getState().open).toBe(false);
});
