/**
 * Health lives inside Self-check now. Opening Self-check shows the health rows the person sees, with a stale backup as a warning.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { SelfCheckScreen } from '../../../src/screens/SelfCheckScreen';
import { useBackupReminder } from '../../../src/atlasTools/backupReminder';
import { useOfflineSendQueue } from '../../../src/services/chat/offlineSendQueue';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn(), addListener: () => () => undefined }),
}));

it('shows the health rows inside Self-check and marks a stale backup', () => {
  useBackupReminder.setState({ lastBackupAt: Date.now() - 20 * 864e5 });
  useOfflineSendQueue.setState({ items: [] });
  const view = render(<SelfCheckScreen checks={[]} />);
  expect(view.getByTestId('health-screen')).toBeTruthy();
  expect(view.getByTestId('health-backup').props.accessibilityLabel).toBe('Last backup: 20 days ago');
  expect(view.getByTestId('health-queue').props.accessibilityLabel).toBe('Waiting to send: Nothing waiting');
});
