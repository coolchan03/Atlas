/** Backup status card puts the last backup, restore test and next automatic backup in one place. */
import React from 'react';
import { act, render, fireEvent } from '@testing-library/react-native';
import { BackupStatusCard } from '../../../src/components/BackupStatusCard';
import { useBackupReminder } from '../../../src/atlasTools/backupReminder';
import { useAutomaticBackup } from '../../../src/atlasTools/automaticBackup';

const NOW = Date.parse('2027-01-05T12:00:00.000Z');
const DAY = 86400000;
const BACKUP_AT = NOW - 2 * DAY;
const RESTORE_AT = NOW - DAY;

beforeEach(() => {
  useBackupReminder.setState({ lastBackupAt: null, snoozedUntil: 0 });
  useAutomaticBackup.setState({
    enabled: false, uri: '', intervalDays: 7, configuredAt: 0, lastSuccess: 0, lastAttempt: 0,
    lastError: '', lastName: '', lastVerifiedRestore: 0,
  });
});

it('shows backup status and opens the manual backup flow when automatic backup is off', () => {
  useBackupReminder.setState({ lastBackupAt: BACKUP_AT });
  useAutomaticBackup.setState({ lastVerifiedRestore: RESTORE_AT });
  const onManualBackup = jest.fn();
  const view = render(<BackupStatusCard onManualBackup={onManualBackup} now={NOW} />);
  expect(view.getByTestId('backup-status-last')).toHaveTextContent(`Last backup: ${new Date(BACKUP_AT).toLocaleString()}`);
  expect(view.getByTestId('backup-status-restore')).toHaveTextContent(`Restore test: passed ${new Date(RESTORE_AT).toLocaleString()}`);
  expect(view.getByTestId('backup-status-next')).toHaveTextContent('Automatic backup: off');
  fireEvent.press(view.getByTestId('backup-status-now'));
  expect(onManualBackup).toHaveBeenCalledTimes(1);
});

it('shows the next automatic backup, due state, latest backup and an error', () => {
  useBackupReminder.setState({ lastBackupAt: BACKUP_AT });
  useAutomaticBackup.setState({
    enabled: true, uri: 'content://provider/tree/backup', intervalDays: 7, configuredAt: NOW - 2 * DAY,
    lastSuccess: BACKUP_AT, lastAttempt: 0, lastError: 'The backup folder is not writable.', lastName: 'backup.atlasbackup', lastVerifiedRestore: 0,
  });
  const view = render(<BackupStatusCard now={NOW} />);
  expect(view.getByTestId('backup-status-last')).toHaveTextContent(`Last backup: ${new Date(BACKUP_AT).toLocaleString()}`);
  expect(view.getByTestId('backup-status-restore')).toHaveTextContent('Restore test: not tested yet');
  expect(view.getByTestId('backup-status-next')).toHaveTextContent(`Next automatic backup: ${new Date(NOW + 5 * DAY).toLocaleString()}`);
  expect(view.getByTestId('backup-status-error')).toHaveTextContent('The backup folder is not writable.');
  expect(view.getByTestId('backup-status-error').props.accessibilityRole).toBe('alert');

  act(() => { useAutomaticBackup.setState({ configuredAt: NOW - 8 * DAY, lastSuccess: 0, lastAttempt: 0 }); });
  expect(view.getByTestId('backup-status-next')).toHaveTextContent('Next automatic backup: due now (runs while Atlantis is open and unlocked)');
});
