import { nextAutomaticBackupAt, type BackupSchedule } from '../../src/atlasTools/automaticBackupPolicy';
import { backupStatusDetails } from '../../src/atlasTools/backupStatus';

const day = 86400000;
const schedule: BackupSchedule = {
  enabled: true, uri: 'content://example/tree/folder', intervalDays: 7,
  configuredAt: day, lastSuccess: 0, lastAttempt: 0,
};
const auto = { ...schedule, lastVerifiedRestore: 0 };

it('calculates the next automatic backup from the later of setup and last success', () => {
  expect(nextAutomaticBackupAt(schedule, 2 * day)).toBe(8 * day);
  expect(nextAutomaticBackupAt({ ...schedule, lastSuccess: 5 * day }, 6 * day)).toBe(12 * day);
  expect(nextAutomaticBackupAt({ ...schedule, enabled: false }, 2 * day)).toBeNull();
  expect(nextAutomaticBackupAt({ ...schedule, uri: 'file:///etc' }, 2 * day)).toBeNull();
});

it('combines manual and automatic backups in one status with restore test and due state', () => {
  const details = backupStatusDetails(3 * day, { ...auto, lastSuccess: 2 * day, lastVerifiedRestore: 4 * day }, 9 * day);
  expect(details).toEqual({ lastBackupAt: 3 * day, restoreTestAt: 4 * day, nextAt: 9 * day, nextDue: true });

  const waiting = backupStatusDetails(null, { ...auto, lastSuccess: 2 * day }, 5 * day);
  expect(waiting.lastBackupAt).toBe(2 * day);
  expect(waiting.restoreTestAt).toBeNull();
  expect(waiting.nextDue).toBe(false);

  expect(backupStatusDetails(null, { ...auto, enabled: false }, 5 * day)).toMatchObject({ lastBackupAt: null, nextAt: null, nextDue: false });
});

it('handles empty manual and automatic history', () => {
  expect(backupStatusDetails(null, auto, 2 * day)).toEqual({ lastBackupAt: null, restoreTestAt: null, nextAt: 8 * day, nextDue: false });
});
