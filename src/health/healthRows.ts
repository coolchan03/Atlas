/**
 * The health rows: one line per thing that can quietly go wrong (backup, sync, queued messages, storage, model fit).
 * Pure: the screen gathers the numbers from each store and this decides what each row says and how serious it is.
 */
import { modelMemoryBudgetMB } from '../services/memoryBudget';

export type HealthTone = 'ok' | 'warn' | 'bad';
export interface HealthRow { id: 'backup' | 'sync' | 'queue' | 'storage' | 'memory'; label: string; value: string; tone: HealthTone }

export interface HealthInput {
  now: number;
  /** When the phone was last backed up, or null if never. */
  lastBackupAt: number | null;
  /** Messages waiting in the offline send queue. */
  queuedSends: number;
  nearby: { enabled: boolean; lastSync?: string; lastError?: string };
  storageBytes: number;
  totalRamMB: number;
  /** The largest downloaded text model's file size, or null when no model is downloaded. */
  largestModelMB: number | null;
}

const DAY = 864e5;
const BACKUP_STALE_DAYS = 14;

export const formatBytes = (bytes: number): string => (bytes >= 1024 ** 3
  ? `${(bytes / 1024 ** 3).toFixed(1)} GB`
  : `${Math.round(bytes / 1024 ** 2)} MB`);

export function healthRows(i: HealthInput): HealthRow[] {
  const backupAgeDays = i.lastBackupAt === null ? null : Math.floor((i.now - i.lastBackupAt) / DAY);
  const backup: HealthRow = backupAgeDays === null
    ? { id: 'backup', label: 'Last backup', value: 'Never backed up', tone: 'warn' }
    : { id: 'backup', label: 'Last backup', value: backupAgeDays === 0 ? 'Today' : `${backupAgeDays} day${backupAgeDays === 1 ? '' : 's'} ago`, tone: backupAgeDays > BACKUP_STALE_DAYS ? 'warn' : 'ok' };

  const sync: HealthRow = !i.nearby.enabled
    ? { id: 'sync', label: 'Device sync', value: 'Not set up', tone: 'ok' }
    : i.nearby.lastError
      ? { id: 'sync', label: 'Device sync', value: `Last sync failed: ${i.nearby.lastError}`, tone: 'bad' }
      : { id: 'sync', label: 'Device sync', value: i.nearby.lastSync ? `Last synced ${i.nearby.lastSync}` : 'Not synced yet', tone: 'ok' };

  const queue: HealthRow = i.queuedSends === 0
    ? { id: 'queue', label: 'Waiting to send', value: 'Nothing waiting', tone: 'ok' }
    : { id: 'queue', label: 'Waiting to send', value: `${i.queuedSends} message${i.queuedSends === 1 ? '' : 's'} waiting for a model`, tone: 'warn' };

  const storage: HealthRow = { id: 'storage', label: 'Storage used', value: formatBytes(i.storageBytes), tone: 'ok' };

  const budget = modelMemoryBudgetMB(i.totalRamMB);
  const memory: HealthRow = i.largestModelMB === null
    ? { id: 'memory', label: 'Model fits memory', value: 'No model downloaded', tone: 'ok' }
    : i.largestModelMB <= budget
      ? { id: 'memory', label: 'Model fits memory', value: `Largest model fits (${formatBytes(i.largestModelMB * 1024 ** 2)} of ${formatBytes(budget * 1024 ** 2)})`, tone: 'ok' }
      : { id: 'memory', label: 'Model fits memory', value: `Largest model is over this phone's budget (${formatBytes(i.largestModelMB * 1024 ** 2)} of ${formatBytes(budget * 1024 ** 2)})`, tone: 'warn' };

  return [backup, sync, queue, storage, memory];
}
