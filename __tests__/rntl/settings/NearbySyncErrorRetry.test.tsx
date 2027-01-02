/** A background sync failure is shown in settings with a Try again action. */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

it('shows the last sync issue and clears it after Try again succeeds', async () => {
  const RN = require('react-native');
  RN.Platform.OS = 'android';
  RN.NativeModules.AtlasNearbySync = {
    start: jest.fn(async () => ({ deviceId: 'mine1234abcd', name: 'Android device', address: '192.168.1.5', port: 47839 })),
    stop: jest.fn(async () => true),
    invitation: jest.fn(async () => 'atlas://sync?id=mine1234abcd&key=x'),
    pair: jest.fn(),
    sync: jest.fn(),
    respond: jest.fn(async () => true),
    peers: jest.fn(async () => []),
    unpair: jest.fn(async () => true),
    addListener: jest.fn(),
    removeListeners: jest.fn(),
  };
  jest.spyOn(RN.Alert, 'alert').mockImplementation(() => undefined);
  const { NearbySyncSettings } = require('../../../src/components/settings/NearbySyncSettings');
  const { nearbySync } = require('../../../src/services/nearbySync');
  const screen = render(<NearbySyncSettings />);

  fireEvent(screen.getByTestId('nearby-sync-toggle'), 'valueChange', true);
  await waitFor(() => expect(nearbySync.getStatus().enabled).toBe(true));

  act(() => { (nearbySync as any).publish({ lastError: 'Could not reach the paired device at its saved address.' }); });
  expect(screen.getByTestId('nearby-last-error')).toHaveTextContent(/Could not reach the paired device/);
  expect(screen.getByTestId('nearby-last-error').props.accessibilityRole).toBe('alert');
  expect(screen.getByTestId('nearby-sync-retry').props.accessibilityLabel).toBe('Try sync again');

  fireEvent.press(screen.getByTestId('nearby-sync-retry'));
  await waitFor(() => expect(screen.queryByTestId('nearby-last-error')).toBeNull());
  expect(nearbySync.getStatus().lastError).toBeUndefined();
  await nearbySync.setEnabled(false);
});
