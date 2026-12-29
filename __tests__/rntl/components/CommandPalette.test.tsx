import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { CommandPalette } from '../../../src/navigation/CommandPalette';
import { useCommandPaletteOpen } from '../../../src/navigation/commandPaletteOpen';
import { useDesktopLayout } from '../../../src/windowsHost/desktopLayout';
import { navigationRef } from '../../../src/utils/navigationRef';

jest.mock('../../../src/utils/navigationRef', () => ({
  navigationRef: { isReady: jest.fn(() => true), navigate: jest.fn() },
}));

describe('CommandPalette', () => {
  beforeEach(() => {
    (navigationRef.navigate as jest.Mock).mockClear();
    act(() => useCommandPaletteOpen.getState().setOpen(true));
  });

  afterEach(() => {
    act(() => useCommandPaletteOpen.getState().setOpen(false));
  });

  it('filters entries as the person types and opens settings on a tap', () => {
    const { getByTestId, queryByTestId } = render(<CommandPalette />);
    expect(getByTestId('palette-item-newChat')).toBeTruthy();

    fireEvent.changeText(getByTestId('command-palette-input'), 'settings');
    expect(queryByTestId('palette-item-newChat')).toBeNull();

    fireEvent.press(getByTestId('palette-item-openSettings'));
    expect(navigationRef.navigate).toHaveBeenCalledWith('Main', { screen: 'SettingsTab' });
    expect(useCommandPaletteOpen.getState().open).toBe(false);
  });

  it('offers discoverable inspector dock commands and moves the inspector from the palette', () => {
    useDesktopLayout.setState({ inspectorDock: 'right' });
    const { getByTestId } = render(<CommandPalette />);
    fireEvent.changeText(getByTestId('command-palette-input'), 'dock inspector');
    expect(getByTestId('palette-item-dockInspectorLeft')).toBeTruthy();
    fireEvent.press(getByTestId('palette-item-dockInspectorLeft'));
    expect(useDesktopLayout.getState().inspectorDock).toBe('left');
    expect(useCommandPaletteOpen.getState().open).toBe(false);
    act(() => useCommandPaletteOpen.getState().setOpen(true));
    fireEvent.changeText(getByTestId('command-palette-input'), 'dock inspector');
    fireEvent.press(getByTestId('palette-item-dockInspectorRight'));
    expect(useDesktopLayout.getState().inspectorDock).toBe('right');
  });
});
