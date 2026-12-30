/** How chats are read: suggested next messages, and whether long code lines wrap. Remembered. */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface ReadingPrefs {
  replyChips: boolean;
  wrapCode: boolean;
  set: (patch: Partial<Pick<ReadingPrefs, 'replyChips' | 'wrapCode'>>) => void;
}

export const useReadingPrefs = create<ReadingPrefs>()(persist((set) => ({
  replyChips: true,
  wrapCode: false,
  set: (patch) => set(patch),
}), { name: 'atlas-reading-prefs', version: 1, storage: createJSONStorage(() => AsyncStorage), partialize: (s) => ({ replyChips: s.replyChips, wrapCode: s.wrapCode }) }));
