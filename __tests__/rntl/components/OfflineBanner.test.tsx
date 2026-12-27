/** The offline banner shows only while the device has no connection, and says that models on the phone still work. */
import React from 'react';
import { render, screen } from '@testing-library/react-native';

jest.mock('../../../src/services/networkStatus', () => {
  const actual = jest.requireActual('../../../src/services/networkStatus');
  return { ...actual, startNetworkWatch: jest.fn(() => () => undefined) };
});

import { OfflineBanner } from '../../../src/components/OfflineBanner';
import { useNetworkStatus } from '../../../src/services/networkStatus';

beforeEach(() => { useNetworkStatus.setState({ offline: false }); });

it('shows nothing while the device is online', () => {
  render(<OfflineBanner />);
  expect(screen.queryByTestId('offline-banner')).toBeNull();
});

it('shows a banner with what still works when the device is offline', () => {
  useNetworkStatus.setState({ offline: true });
  render(<OfflineBanner />);
  expect(screen.getByTestId('offline-banner')).toBeTruthy();
  expect(screen.getByText(/No internet connection/)).toBeTruthy();
  expect(screen.getByText(/Models on this phone still work/)).toBeTruthy();
});
