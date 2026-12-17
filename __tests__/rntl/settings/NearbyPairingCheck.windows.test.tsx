import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { codeForLink, formatCode } from '../../../src/pairing/pairingCode';

it('shows the matching pairing code in Windows through the desktop sync bridge', async () => {
  const RN = require('react-native');
  RN.Platform.OS = 'web';
  delete RN.NativeModules.AtlasNearbySync;
  const link = `atlas://sync?id=phone5678&ip=192.168.1.9&port=47839&key=${'b'.repeat(43)}`;
  let onMessage: ((message: unknown) => void) | undefined;
  const nearby = {
    start: jest.fn(async () => ({ deviceId: 'windows1234', address: '192.168.1.9', port: 47839 })),
    stop: jest.fn(async () => true), invitation: jest.fn(async () => link),
    pair: jest.fn(), sync: jest.fn(), respond: jest.fn(async () => true),
    peers: jest.fn(async () => []), unpair: jest.fn(async () => true),
    onMessage: jest.fn((callback: (message: unknown) => void) => {
      onMessage = callback;
      return () => { onMessage = undefined; };
    }),
  };
  Object.defineProperty(globalThis, 'atlasHost', { configurable: true, value: { nearby } });
  const { NearbySyncSettings } = require('../../../src/components/settings/NearbySyncSettings');
  const { nearbySync } = require('../../../src/services/nearbySync');

  const screen = render(<NearbySyncSettings />);
  fireEvent(screen.getByTestId('nearby-sync-toggle'), 'valueChange', true);
  fireEvent.press(await screen.findByTestId('nearby-pair-button'));
  await waitFor(() => expect(nearby.invitation).toHaveBeenCalled());
  expect(nearby.onMessage).toHaveBeenCalledTimes(1);

  onMessage?.({ requestId: 'windows-pair-request', peerId: 'phone5678', payload: '{}', newPair: true });
  const expected = formatCode(codeForLink(link));
  expect(await screen.findByTestId('nearby-pairing-check-code')).toHaveTextContent(`Code: ${expected}`);

  fireEvent.press(screen.getByTestId('nearby-pairing-cancel'));
  await waitFor(() => expect(nearby.respond).toHaveBeenCalledWith('windows-pair-request', expect.stringContaining('error')));
  await nearbySync.setEnabled(false);
  delete (globalThis as { atlasHost?: unknown }).atlasHost;
  RN.Platform.OS = 'android';
});
