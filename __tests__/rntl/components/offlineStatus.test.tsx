/** The app-wide status strip shows the offline banner and queued-message note on every main screen. */
import React from 'react';
import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

jest.mock('react-native-safe-area-context', () => {
  const mock = require('react-native-safe-area-context/jest/mock').default;
  return { ...mock, useSafeAreaInsets: () => ({ top: 24, bottom: 0, left: 0, right: 0 }) };
});

jest.mock('../../../src/services/networkStatus', () => {
  const actual = jest.requireActual('../../../src/services/networkStatus');
  return { ...actual, startNetworkWatch: jest.fn(() => () => undefined) };
});

import { AppOfflineStatus, AppOfflineStatusProvider, OfflineQueueNotice } from '../../../src/components/OfflineQueueNotice';
import { useNetworkStatus, startNetworkWatch } from '../../../src/services/networkStatus';
import { useOfflineSendQueue } from '../../../src/services/chat/offlineSendQueue';

beforeEach(() => {
  useNetworkStatus.setState({ offline: false });
  useOfflineSendQueue.setState({ items: [] });
  jest.clearAllMocks();
});

describe('OfflineQueueNotice', () => {
  it('shows nothing when no message is queued', () => {
    render(<OfflineQueueNotice />);
    expect(screen.queryByTestId('offline-queue-notice')).toBeNull();
  });

  it('shows the saved-to-send-later note and count while online', () => {
    useOfflineSendQueue.setState({ items: [
      { id: 'q1', conversationId: 'c1', text: 'first' },
      { id: 'q2', conversationId: 'c1', text: 'second' },
    ] });
    render(<OfflineQueueNotice />);
    const note = screen.getByTestId('offline-queue-notice');
    expect(note.props.accessibilityRole).toBe('alert');
    expect(note.props.accessibilityLiveRegion).toBe('polite');
    expect(screen.getByText('Saved to send later. 2 queued messages will send when you choose a model.')).toBeTruthy();
  });

  it('says saved offline when the device is offline and clears the note once the queue is empty', () => {
    useNetworkStatus.setState({ offline: true });
    useOfflineSendQueue.setState({ items: [{ id: 'q1', conversationId: 'c1', text: 'hello' }] });
    render(<OfflineQueueNotice />);
    expect(screen.getByText('Saved offline. 1 queued message will send when you choose a model.')).toBeTruthy();
    act(() => { useOfflineSendQueue.setState({ items: [] }); });
    expect(screen.queryByTestId('offline-queue-notice')).toBeNull();
  });
});

describe('AppOfflineStatus', () => {
  it('watches the connection while hidden and renders no strip while online with no queue', () => {
    render(<AppOfflineStatus />);
    expect(startNetworkWatch).toHaveBeenCalled();
    expect(screen.queryByTestId('app-offline-status')).toBeNull();
    expect(screen.queryByTestId('offline-banner')).toBeNull();
  });

  it('shows the offline banner on all main screens and clears it when online returns', () => {
    useNetworkStatus.setState({ offline: true });
    render(<AppOfflineStatus />);
    expect(screen.getByTestId('app-offline-status')).toBeTruthy();
    expect(screen.getByTestId('offline-banner')).toBeTruthy();
    act(() => { useNetworkStatus.setState({ offline: false }); });
    expect(screen.queryByTestId('app-offline-status')).toBeNull();
    expect(screen.queryByTestId('offline-banner')).toBeNull();
  });

  it('shows both the offline banner and the queued note when offline with a queued message', () => {
    useNetworkStatus.setState({ offline: true });
    useOfflineSendQueue.setState({ items: [{ id: 'q1', conversationId: 'c1', text: 'hello' }] });
    render(<AppOfflineStatus />);
    expect(screen.getByTestId('offline-banner')).toBeTruthy();
    expect(screen.getByTestId('offline-queue-notice')).toBeTruthy();
  });

  it('removes the top safe area for screens while the strip is visible and restores it when hidden', () => {
    const Probe = () => (
      <SafeAreaInsetsContext.Consumer>
        {(insets) => <Text testID="screen-top-inset">{String(insets?.top)}</Text>}
      </SafeAreaInsetsContext.Consumer>
    );
    const view = render(<AppOfflineStatusProvider><Probe /></AppOfflineStatusProvider>);
    expect(view.getByTestId('screen-top-inset').props.children).toBe('24');
    act(() => { useNetworkStatus.setState({ offline: true }); });
    expect(view.getByTestId('screen-top-inset').props.children).toBe('0');
    expect(view.getByTestId('app-offline-status')).toBeTruthy();
    act(() => { useNetworkStatus.setState({ offline: false }); });
    expect(view.getByTestId('screen-top-inset').props.children).toBe('24');
  });
});
