/**
 * Shared conflict count so the Storage entry, the section and Settings can show the same number without each one
 * scanning the stores on every render. Loading failures show no count rather than a false zero-conflict claim.
 */
import { create } from 'zustand';
import { listItemConflicts, listStoreConflicts } from '../../services/nearbySync/conflicts';

interface SyncConflictCountState {
  count: number;
  loaded: boolean;
  refresh: () => Promise<number>;
  report: (count: number) => void;
  reset: () => void;
}

export const useSyncConflictCount = create<SyncConflictCountState>((set) => ({
  count: 0,
  loaded: false,
  report: (count) => set({ count: Math.max(0, count), loaded: true }),
  reset: () => set({ count: 0, loaded: false }),
  refresh: async () => {
    try {
      const items = listItemConflicts().length;
      const stores = (await listStoreConflicts()).length;
      const total = items + stores;
      set({ count: total, loaded: true });
      return total;
    } catch {
      // Do not report zero conflicts (or keep an old count) when the read failed.
      set({ count: 0, loaded: false });
      return 0;
    }
  },
}));
