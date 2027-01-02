/** Sync settings show the last successful sync time beside each paired device. */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

it('shows a last sync line for each trusted device', async () => {
  const RN = require('react-native');
  RN.Platform.OS = 'android';
  RN.NativeModules.AtlasNearbySync = {
    start: jest.fn(async () => ({ deviceId: 'mine1234abcd', name: 'Android device', address: '192.168.1.5', port: 47839 })),
    stop: jest.fn(async () => true), invitation: jest.fn(async () => 'atlas://sync?id=mine1234abcd&key=x'),
    pair: jest.fn(), sync: jest.fn(), respond: jest.fn(async () => true),
    peers: jest.fn(async () => [{ id: 'peer12345678', address: '192.168.1.9', name: 'Pixel 9' }]),
    unpair: jest.fn(async () => true), addListener: jest.fn(), removeListeners: jest.fn(),
  };
  jest.spyOn(RN.Alert, 'alert').mockImplementation(() => undefined);
  const { NearbySyncSettings } = require('../../../src/components/settings/NearbySyncSettings');
  const { nearbySync } = require('../../../src/services/nearbySync');
  const screen = render(<NearbySyncSettings />);
  fireEvent(screen.getByTestId('nearby-sync-toggle'), 'valueChange', true);
  expect(await screen.findByTestId('peer-last-sync-peer12345678')).toHaveTextContent('Not synced yet');

  act(() => { (nearbySync as any).publish({ peerLastSync: { peer12345678: new Date().toISOString() } }); });
  expect(screen.getByTestId('peer-last-sync-peer12345678')).toHaveTextContent('Synced just now');

  act(() => { (nearbySync as any).publish({ peerLastSync: { peer12345678: new Date(Date.now() - 2 * 86400000).toISOString() } }); });
  expect(screen.getByTestId('peer-last-sync-peer12345678')).toHaveTextContent('Synced 2 days ago');

  await nearbySync.setEnabled(false);
  await waitFor(() => expect(nearbySync.getStatus().enabled).toBe(false));
});
