import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from './engine';
import {
  ROUNDTABLE_ACTIVE_LIMIT, archiveSessionAt, deleteSessionAt, normalizeLibrary, restoreSessionAt, saveSessionAt,
  type RoundtableLibrary,
} from './retention';

interface RoundtableState {
  /** Active roundtables, newest first. */
  sessions: Session[];
  /** Older roundtables moved here when the active limit is reached. Never deleted automatically. */
  archived: Session[];
  /** Saves or replaces a session; a full active list archives the oldest instead of dropping it. */
  save: (s: Session) => void;
  /** Permanently removes a session from active and archived after the person confirms. */
  remove: (id: string) => void;
  archive: (id: string) => void;
  restore: (id: string) => void;
  get: (id: string) => Session | undefined;
}

const currentLibrary = (state: RoundtableLibrary): RoundtableLibrary => ({ sessions: state.sessions, archived: state.archived });

export const useRoundtables = create<RoundtableState>()(persist((set, get) => ({
  sessions: [],
  archived: [],
  save: (s) => set((st) => saveSessionAt(currentLibrary(st), s, { limit: ROUNDTABLE_ACTIVE_LIMIT })),
  remove: (id) => set((st) => deleteSessionAt(currentLibrary(st), id)),
  archive: (id) => set((st) => archiveSessionAt(currentLibrary(st), id)),
  restore: (id) => set((st) => restoreSessionAt(currentLibrary(st), id, { limit: ROUNDTABLE_ACTIVE_LIMIT })),
  get: (id) => [...get().sessions, ...get().archived].find((x) => x.id === id),
}), {
  name: 'atlas-roundtable',
  version: 2,
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ sessions: s.sessions, archived: s.archived }),
  migrate: (persisted: unknown) => {
    const migrated = normalizeLibrary(persisted);
    return { sessions: migrated.sessions, archived: migrated.archived };
  },
  merge: (persisted, current) => {
    const migrated = normalizeLibrary(persisted);
    return { ...current, sessions: migrated.sessions, archived: migrated.archived };
  },
}));
