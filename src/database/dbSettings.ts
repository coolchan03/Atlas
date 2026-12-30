/**
 * The database settings. Read only is the default: nothing can change the database until the person switches on edit mode, and
 * even then each change is shown and asked about first. `current` is the database last opened in the Database screen, so the AI
 * can use it without a path.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface DbSettings {
  editMode: boolean;
  current: string | null;
  /** The last few queries that ran, newest first. */
  recent: string[];
  remember: (sql: string) => void;
  setEditMode: (on: boolean) => void;
  setCurrent: (file: string | null) => void;
}

export const RECENT_QUERIES = 5;

export const useDbSettings = create<DbSettings>()(persist((set) => ({
  editMode: false,
  current: null,
  recent: [],
  remember: (sql) => set((s) => ({ recent: [sql, ...s.recent.filter((q) => q !== sql)].slice(0, RECENT_QUERIES) })),
  setEditMode: (on) => set({ editMode: on }),
  setCurrent: (file) => set({ current: file }),
}), { name: 'atlas-database', storage: createJSONStorage(() => AsyncStorage) }));
