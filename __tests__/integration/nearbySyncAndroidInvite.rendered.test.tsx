/**
 * An Android phone shows its pairing invitation and the other device scans it. The request reaches this phone the way the
 * Android module delivers it (its 'AtlasNearbyMessage' event, not a direct call), and the code on the invitation screen, the
 * code in the pairing check and the code the scanning device shows for the same link are all one code, although Android's
 * link puts its parameters in another order than Windows'. Fakes only the device boundary: the native module and its emitter.
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { pairingCodeFor } from '../../src/services/nearbySync/pairingLink';

type Listener = (event: unknown) => void;

it('answers a pairing request delivered by the Android event and shows one code on both screens', async () => {
  const RN = require('react-native');
  RN.Platform.OS = 'android';
  const listeners: Record<string, Listener> = {};
  class FakeEmitter {
    addListener(name: string, fn: Listener) { listeners[name] = fn; return { remove: () => { delete listeners[name]; } }; }
  }
  // Exactly as Uri.Builder writes it in AtlasNearbySyncModule.invitation(): id, port, every ip, key.
  const androidLink = `atlas://sync?id=mine5678abcd&port=47839&ip=192.168.1.20&ip=10.0.0.4&key=${'a'.repeat(43)}`;
  const scannedOnWindows = `atlas://sync?id=mine5678abcd&ip=192.168.1.20&ip=10.0.0.4&port=47839&key=${'a'.repeat(43)}`;
  RN.NativeModules.AtlasNearbySync = {
    start: jest.fn(async () => ({ deviceId: 'mine5678abcd', address: '192.168.1.20', port: 47839 })),
    stop: jest.fn(async () => true), peers: jest.fn(async () => []), invitation: jest.fn(async () => androidLink),
    respond: jest.fn(async () => true), addListener: jest.fn(), removeListeners: jest.fn(),
  };
  const { NearbySyncSettings } = require('../../src/components/settings/NearbySyncSettings');
  const { nearbySync } = require('../../src/services/nearbySync');
  // Replaced after the app's modules load, so only the sync service's own subscription (made when sync starts) sees the fake.
  const realEmitter = RN.NativeEventEmitter;
  Object.defineProperty(RN, 'NativeEventEmitter', { configurable: true, value: FakeEmitter });

  const screen = render(<NearbySyncSettings />);
  fireEvent(screen.getByTestId('nearby-sync-toggle'), 'valueChange', true);
  fireEvent.press(await screen.findByTestId('nearby-pair-button'));
  const expected = `Code: ${pairingCodeFor(scannedOnWindows)}`;
  expect(await screen.findByTestId('nearby-pairing-code')).toHaveTextContent(expected);

  // The native module emits the request; the service must be listening on that exact event.
  await waitFor(() => expect(listeners.AtlasNearbyMessage).toBeDefined());
  listeners.AtlasNearbyMessage({ requestId: 'android-pair-1', peerId: 'scanner123456', payload: '{}', newPair: true });
  expect(await screen.findByTestId('nearby-pairing-check-code')).toHaveTextContent(expected);

  fireEvent.press(screen.getByTestId('nearby-pairing-cancel'));
  await waitFor(() => expect(RN.NativeModules.AtlasNearbySync.respond).toHaveBeenCalledWith('android-pair-1', expect.stringContaining('error')));
  await nearbySync.setEnabled(false);
  expect(listeners.AtlasNearbyMessage).toBeUndefined();
  Object.defineProperty(RN, 'NativeEventEmitter', { configurable: true, value: realEmitter });
});
