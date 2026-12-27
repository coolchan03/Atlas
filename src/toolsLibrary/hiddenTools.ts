/** Tools the person hid from the Tools library and Home favorites. Saved so they stay hidden. */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

/** Hidden for new installs: the basic calculator, and Game sheets and dice (a contextual Game Master tool). */
export const DEFAULT_HIDDEN_TOOLS: readonly string[] = ['calculator', 'app:GameSheets'];

interface HiddenToolsState {
  hidden: string[];
  hide: (id: string) => void;
  show: (id: string) => void;
}

/** Version 2 adds Game sheets and dice to the hidden list once for existing installs; the person can show it again. */
export function migrateHiddenTools(persisted: unknown, version: number): { hidden: string[] } {
  const raw = (persisted && typeof persisted === 'object' ? persisted : {}) as { hidden?: unknown };
  const saved = Array.isArray(raw.hidden) ? raw.hidden.filter((x): x is string => typeof x === 'string') : [];
  if (version < 2) return { hidden: saved.includes('app:GameSheets') ? saved : [...saved, 'app:GameSheets'] };
  return { hidden: saved };
}

export const useHiddenTools = create<HiddenToolsState>()(persist((set) => ({
  hidden: [...DEFAULT_HIDDEN_TOOLS],
  hide: (id) => set((s) => ({ hidden: s.hidden.includes(id) ? s.hidden : [...s.hidden, id] })),
  show: (id) => set((s) => ({ hidden: s.hidden.filter((x) => x !== id) })),
}), {
  name: 'atlas-hidden-tools',
  version: 2,
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ hidden: s.hidden }),
  migrate: (persisted, version) => migrateHiddenTools(persisted, version),
}));
