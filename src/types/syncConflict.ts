/** Where a sync conflict copy came from: which side it was on this device when sync kept both versions. */
export interface SyncConflictOrigin {
  side: 'local' | 'remote';
  device?: string;
  otherDevice?: string;
  recordedAt?: number;
}
