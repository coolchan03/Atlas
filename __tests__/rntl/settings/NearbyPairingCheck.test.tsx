/**
 * The inviting phone: another phone scans its code, and this phone shows the same code on its own and waits for the person to
 * confirm it. Cancel refuses the pairing. Fakes only the native sync module.
 */
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { codeForLink, formatCode } from '../../../src/pairing/pairingCode';

it('shows the matching code on the inviting phone and pairs only after the person confirms', async () => {
  const RN = require('react-native');
  RN.Platform.OS = 'android';
  const link = `atlas://sync?id=scanner123&ip=10.0.0.5&port=47839&key=${'a'.repeat(43)}`;
  RN.NativeModules.AtlasNearbySync = {
    start: jest.fn(async () => ({ deviceId: 'mine5678', address: '10.0.0.5', port: 47839 })),
    stop: jest.fn(async () => true), peers: jest.fn(async () => []), invitation: jest.fn(async () => link),
    respond: jest.fn(async () => true), addListener: jest.fn(), removeListeners: jest.fn(),
  };
  const { NearbySyncSettings } = require('../../../src/components/settings/NearbySyncSettings');
  const { nearbySync } = require('../../../src/services/nearbySync');

  const screen = render(<NearbySyncSettings />);
  fireEvent(screen.getByTestId('nearby-sync-toggle'), 'valueChange', true);
  fireEvent.press(await screen.findByTestId('nearby-pair-button'));
  await waitFor(() => expect(RN.NativeModules.AtlasNearbySync.invitation).toHaveBeenCalled());

  // The other phone asks to pair: the native side hands this phone the request.
  const request = (nearbySync as any).incoming({ requestId: 'req-1', peerId: 'scanner123', payload: '{}', newPair: true });
  const expected = formatCode(codeForLink(link));
  expect(await screen.findByTestId('nearby-pairing-check-code')).toHaveTextContent(`Code: ${expected}`);
  expect(RN.NativeModules.AtlasNearbySync.respond).not.toHaveBeenCalled();

  fireEvent.press(screen.getByTestId('nearby-pairing-cancel'));
  await request;
  expect(RN.NativeModules.AtlasNearbySync.respond.mock.calls[0][0]).toBe('req-1');
  expect(RN.NativeModules.AtlasNearbySync.respond.mock.calls[0][1]).toContain('error');
  await waitFor(() => expect(screen.queryByTestId('nearby-pairing-check')).toBeNull());
  RN.NativeModules.AtlasNearbySync.stop = jest.fn(async () => true);
  await nearbySync.setEnabled(false);
});
