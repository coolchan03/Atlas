import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { DraftVersion } from './draftHistory';

interface State {
  /** Saved versions per document, keyed by `${projectId}:${docId}`. */
  versions: Record<string, DraftVersion[]>;
  /** Keeps the text as the next version, unless it is the same as the last one. Returns the version kept, or null. */
  saveVersion: (key: string, text: string) => DraftVersion | null;
}

export const useDraftHistory = create<State>()(persist((set, get) => ({
  versions: {},
  saveVersion: (key, text) => {
    const list = get().versions[key] ?? [];
    if (list.length && list[list.length - 1].text === text) return null;
    const version: DraftVersion = { n: list.length + 1, text, savedAt: new Date().toISOString() };
    set({ versions: { ...get().versions, [key]: [...list, version] } });
    return version;
  },
}), { name: 'atlas-draft-history', storage: createJSONStorage(() => AsyncStorage) }));
