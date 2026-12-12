/**
 * The health panel in Self-check reads its numbers from the stores: a stale backup and waiting messages show as warnings, and a fresh
 * backup with nothing waiting shows as fine. Only the native device boundary is faked.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { HealthPanel } from '../../../src/health/HealthScreen';
import { useBackupReminder } from '../../../src/atlasTools/backupReminder';
import { useOfflineSendQueue } from '../../../src/services/chat/offlineSendQueue';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn(), addListener: () => () => undefined }),
}));

const DAY = 864e5;

it('shows a stale backup and the messages waiting for a model as warnings', () => {
  useBackupReminder.setState({ lastBackupAt: Date.now() - 20 * DAY });
  useOfflineSendQueue.setState({
    items: [{ id: 'q1', conversationId: 'c', text: 'one' }, { id: 'q2', conversationId: 'c', text: 'two' }],
  });
  const view = render(<HealthPanel />);
  expect(view.getByTestId('health-backup').props.accessibilityLabel).toBe('Last backup: 20 days ago');
  expect(view.getByTestId('health-queue').props.accessibilityLabel).toBe('Waiting to send: 2 messages waiting for a model');
});

it('shows today for a fresh backup and nothing waiting when the queue is empty', () => {
  useBackupReminder.setState({ lastBackupAt: Date.now() });
  useOfflineSendQueue.setState({ items: [] });
  const view = render(<HealthPanel />);
  expect(view.getByTestId('health-backup').props.accessibilityLabel).toBe('Last backup: Today');
  expect(view.getByTestId('health-queue').props.accessibilityLabel).toBe('Waiting to send: Nothing waiting');
});
