import type { StateStorage } from 'zustand/middleware';
import { journalEvent } from '../utils/crashJournal';

/**
 * zustand's persist writes the whole store on every change, also before the saved copy has been read, and also after
 * reading it failed (the store then still holds its empty defaults). For the chats and the projects that write would
 * replace everything saved on the device with what is in memory. This wrapper makes each write wait for the read that
 * started the session, and skips writes while the saved copy could not be read, so an unreadable or still-loading
 * copy is never overwritten. A later successful read (persist.rehydrate) allows writes again. Deleting stays allowed.
 */
export function readBeforeWrite(inner: StateStorage, label: string): StateStorage {
  let read: Promise<boolean> | null = null;
  return {
    getItem: (name) => {
      const result = Promise.resolve().then(() => inner.getItem(name));
      read = result.then(() => true, () => false);
      return result;
    },
    setItem: async (name, value) => {
      if (read && !(await read)) {
        // Skipped, not thrown: persist does not wait for its writes, so a throw would only be an unhandled rejection.
        journalEvent(`[STORE-SAVE] ${label}: not saved, because the saved copy could not be opened this session`);
        return;
      }
      await inner.setItem(name, value);
    },
    removeItem: (name) => inner.removeItem(name),
  };
}
