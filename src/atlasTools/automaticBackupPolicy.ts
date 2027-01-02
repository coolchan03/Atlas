export type BackupInterval = 1 | 3 | 7 | 30;
export type BackupSchedule = {enabled: boolean; uri: string; intervalDays: BackupInterval; configuredAt: number; lastSuccess: number; lastAttempt: number};
export function automaticBackupDue(s: BackupSchedule, now: number): boolean {
  if (!s.enabled || !s.uri.startsWith('content://') || ![1,3,7,30].includes(s.intervalDays) || !Number.isFinite(now)) return false;
  const origin = Math.max(s.configuredAt, s.lastSuccess);
  return Number.isFinite(origin) && Number.isFinite(s.lastAttempt) && now >= origin &&
    now - origin >= s.intervalDays * 86400000 && now - s.lastAttempt >= 15 * 60000;
}
/** When the next automatic backup is due, or null when automatic backup is off or malformed. */
export function nextAutomaticBackupAt(s: BackupSchedule, now: number): number | null {
  if (!s.enabled || !s.uri.startsWith('content://') || ![1,3,7,30].includes(s.intervalDays) || !Number.isFinite(now)) return null;
  const origin = Math.max(s.configuredAt, s.lastSuccess);
  return Number.isFinite(origin) ? origin + s.intervalDays * 86400000 : null;
}
