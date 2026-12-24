/** Tools the person hid from the Tools library and Home favorites. Saved so they stay hidden. */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface HiddenToolsState {
  hidden: string[];
  hide: (id: string) => void;
  show: (id: string) => void;
}

export const useHiddenTools = create<HiddenToolsState>()(persist((set) => ({
  // The basic calculator is hidden for new installs; saved lists keep whatever the person chose.
  hidden: ['calculator'],
  hide: (id) => set((s) => ({ hidden: s.hidden.includes(id) ? s.hidden : [...s.hidden, id] })),
  show: (id) => set((s) => ({ hidden: s.hidden.filter((x) => x !== id) })),
}), { name: 'atlas-hidden-tools', version: 1, storage: createJSONStorage(() => AsyncStorage), partialize: (s) => ({ hidden: s.hidden }) }));
