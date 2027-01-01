/** Friendly device names and peer renaming in the offline sync settings screen. */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

it('shows the name a paired device sends, lets this device be named, and renames a trusted device', async () => {
  const RN = require('react-native');
  RN.Platform.OS = 'android';
  let peers = [{ id: 'peer12345678', address: '192.168.1.9', name: 'Pixel 9' }];
  const setDeviceName = jest.fn(async () => true);
  const renamePeer = jest.fn(async (id: string, alias: string) => {
    peers = peers.map((p) => (p.id === id ? { ...p, alias: alias || undefined } : p));
    return true;
  });
  RN.NativeModules.AtlasNearbySync = {
    start: jest.fn(async () => ({ deviceId: 'mine1234abcd', name: 'Android device', address: '192.168.1.5', port: 47839 })),
    stop: jest.fn(async () => true), invitation: jest.fn(async () => 'atlas://sync?id=mine1234abcd&key=x'),
    pair: jest.fn(), sync: jest.fn(), respond: jest.fn(async () => true),
    peers: jest.fn(async () => peers), unpair: jest.fn(async () => true),
    setDeviceName, renamePeer, addListener: jest.fn(), removeListeners: jest.fn(),
  };
  jest.spyOn(RN.Alert, 'alert').mockImplementation(() => undefined);
  const { NearbySyncSettings } = require('../../../src/components/settings/NearbySyncSettings');
  const { nearbySync } = require('../../../src/services/nearbySync');
  const screen = render(<NearbySyncSettings />);

  fireEvent(screen.getByTestId('nearby-sync-toggle'), 'valueChange', true);
  expect(await screen.findByTestId('peer-name-peer12345678')).toHaveTextContent('Pixel 9');
  expect(screen.queryByText('Device peer1234')).toBeNull();

  expect(screen.getByTestId('nearby-device-name-save').props.accessibilityLabel).toBe('Save device name');
  expect(screen.getByLabelText('Sync with Pixel 9').props.accessibilityRole).toBe('button');
  expect(screen.getByLabelText('Unpair Pixel 9').props.accessibilityRole).toBe('button');
  fireEvent.changeText(screen.getByTestId('nearby-device-name-input'), "Sam's phone");
  fireEvent.press(screen.getByTestId('nearby-device-name-save'));
  await waitFor(() => expect(setDeviceName).toHaveBeenCalledWith("Sam's phone"));

  fireEvent.press(screen.getByTestId('rename-peer12345678'));
  expect(await screen.findByLabelText('Device name')).toBeTruthy();
  expect(screen.getByTestId('nearby-rename-cancel').props.accessibilityRole).toBe('button');
  expect(screen.getByTestId('nearby-rename-save').props.accessibilityLabel).toBe('Save device name');
  fireEvent.changeText(await screen.findByTestId('nearby-rename-input'), 'Office phone');
  fireEvent.press(screen.getByTestId('nearby-rename-save'));
  await waitFor(() => expect(renamePeer).toHaveBeenCalledWith('peer12345678', 'Office phone'));
  await waitFor(() => expect(screen.getByTestId('peer-name-peer12345678')).toHaveTextContent('Office phone'));

  await nearbySync.setEnabled(false);
});
