/**
 * Pairing without a camera: the person shows the pairing code, shares the link to the other
 * device through the system share sheet, and the other device pastes it. Fakes only the device
 * boundary (the native sync module and the system share sheet).
 */
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';

it('shares the pairing link so the other device can paste it', async () => {
  const RN = require('react-native');
  RN.Platform.OS = 'android';
  const link = 'atlas://sync?id=mine5678&key=xyz';
  RN.NativeModules.AtlasNearbySync = {
    start: jest.fn(async () => ({ deviceId: 'mine5678', address: '10.0.0.2', port: 1 })),
    stop: jest.fn(async () => true), peers: jest.fn(async () => []),
    invitation: jest.fn(async () => link),
    addListener: jest.fn(), removeListeners: jest.fn(),
  };
  const share = jest.spyOn(RN.Share, 'share').mockImplementation(async () => ({ action: 'sharedAction' }));
  const { NearbySyncSettings } = require('../../../src/components/settings/NearbySyncSettings');

  const screen = render(<NearbySyncSettings />);
  fireEvent(screen.getByTestId('nearby-sync-toggle'), 'valueChange', true);
  fireEvent.press(await screen.findByTestId('nearby-pair-button'));
  fireEvent.press(await screen.findByTestId('nearby-share-link'));
  await waitFor(() => expect(share).toHaveBeenCalledWith(expect.objectContaining({ message: link })));
  RN.NativeModules.AtlasNearbySync.stop = jest.fn(async () => true);
  await require('../../../src/services/nearbySync').nearbySync.setEnabled(false);
});
