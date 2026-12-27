/** The automatic backup card shows the last successful backup and the last verified restore test separately, plus any failure. */
import React from 'react';
import { render, act } from '@testing-library/react-native';
import { NativeModules, Platform } from 'react-native';

jest.mock('@react-native-documents/picker', () => ({
  pickDirectory: jest.fn(),
  errorCodes: { OPERATION_CANCELED: 'OPERATION_CANCELED' },
  isErrorWithCode: () => false,
}));

import { AutomaticBackupSection } from '../../../src/components/settings/AutomaticBackupSection';
import { DESTINATION_UNWRITABLE_MESSAGE, useAutomaticBackup } from '../../../src/atlasTools/automaticBackup';

const BACKUP_AT = new Date('2026-12-20T09:30:00.000Z').getTime();
const RESTORE_TEST_AT = new Date('2026-12-21T11:45:00.000Z').getTime();

beforeEach(() => {
  (Platform as { OS: string }).OS = 'android';
  (NativeModules as any).AtlasBackupDestination = { validate: jest.fn(async () => true), writeEncrypted: jest.fn() };
  useAutomaticBackup.setState({
    enabled: true, uri: 'content://provider/tree/backup', intervalDays: 7, configuredAt: BACKUP_AT,
    lastSuccess: BACKUP_AT, lastAttempt: BACKUP_AT, lastError: '', lastName: 'OffGridAtlas-backup-2026-12-20.atlasbackup',
    lastVerifiedRestore: 0,
  });
});
afterEach(() => { delete (NativeModules as any).AtlasBackupDestination; });

it('shows last backup and last verified restore test separately, and a failed destination message', () => {
  const view = render(<AutomaticBackupSection />);
  expect(view.getByTestId('automatic-backup-last').props.children).toEqual([
    'Last successful backup: ', new Date(BACKUP_AT).toLocaleString(), '\n', 'OffGridAtlas-backup-2026-12-20.atlasbackup',
  ]);
  expect(view.getByTestId('automatic-backup-restore-test').props.children).toMatch(/No verified restore test yet/);
  expect(view.queryByTestId('automatic-backup-error')).toBeNull();

  act(() => { useAutomaticBackup.setState({ lastVerifiedRestore: RESTORE_TEST_AT, lastError: DESTINATION_UNWRITABLE_MESSAGE }); });
  expect(view.getByTestId('automatic-backup-restore-test').props.children).toBe(`Last verified restore test: ${new Date(RESTORE_TEST_AT).toLocaleString()}`);
  const error = view.getByTestId('automatic-backup-error');
  expect(error.props.children).toBe(DESTINATION_UNWRITABLE_MESSAGE);
  expect(error.props.accessibilityRole).toBe('alert');
  // The failed attempt did not replace the last successful backup line.
  expect(view.getByTestId('automatic-backup-last').props.children).toContain('OffGridAtlas-backup-2026-12-20.atlasbackup');
});
