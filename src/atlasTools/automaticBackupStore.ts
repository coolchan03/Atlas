import AsyncStorage from '@react-native-async-storage/async-storage';
import {create} from 'zustand';
import {persist, createJSONStorage} from 'zustand/middleware';
import type {BackupSchedule} from './automaticBackupPolicy';

/** Persisted schedule and last verified restore test for automatic backups. Kept apart from backup.ts to avoid an import cycle. */
export interface AutomaticBackupState extends BackupSchedule {
  lastError: string;
  lastName: string;
  /** When a scratch restore test last passed for a backup file checked on this device. Separate from lastSuccess. */
  lastVerifiedRestore: number;
}
export const initial: AutomaticBackupState = {enabled:false, uri:'', intervalDays:7, configuredAt:0, lastSuccess:0, lastAttempt:0, lastError:'', lastName:'', lastVerifiedRestore:0};
export const useAutomaticBackup = create<AutomaticBackupState>()(persist(() => initial, {
  name:'atlas-automatic-backup', storage:createJSONStorage(() => AsyncStorage),
  // Schedules saved by older builds have no lastVerifiedRestore. Keep the default so the field is always a number.
  merge: (persisted, current) => {
    const saved = (persisted && typeof persisted === 'object' ? persisted : {}) as Partial<AutomaticBackupState>;
    return {...current, ...saved, lastVerifiedRestore: typeof saved.lastVerifiedRestore === 'number' ? saved.lastVerifiedRestore : current.lastVerifiedRestore};
  },
}));

/** Records that a backup file passed its scratch restore test on this device. */
export function markRestoreVerified(at = Date.now()): void {
  useAutomaticBackup.setState({lastVerifiedRestore: at});
}
