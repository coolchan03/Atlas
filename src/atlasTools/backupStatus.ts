import { nextAutomaticBackupAt, type BackupSchedule } from './automaticBackupPolicy';

/** Shape read by the backup status card, kept small so it can be tested without stores. */
export type BackupStatusInput = BackupSchedule & { lastVerifiedRestore: number };
export interface BackupStatusDetails {
  /** Newest of a manual backup and an automatic backup, or null when none was made. */
  lastBackupAt: number | null;
  restoreTestAt: number | null;
  nextAt: number | null;
  nextDue: boolean;
}

/** One place that answers: when did a backup last finish, did a restore test pass, and when is the next automatic one. */
export function backupStatusDetails(manualLast: number | null, auto: BackupStatusInput, now: number): BackupStatusDetails {
  const latest = Math.max(manualLast ?? 0, auto.lastSuccess || 0);
  const nextAt = nextAutomaticBackupAt(auto, now);
  return {
    lastBackupAt: latest > 0 ? latest : null,
    restoreTestAt: auto.lastVerifiedRestore > 0 ? auto.lastVerifiedRestore : null,
    nextAt,
    nextDue: nextAt !== null && nextAt <= now,
  };
}
