/** Letters the person chose to keep. Words, paper, stickers and placement; a picture of their own is not kept with them. */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Layout } from './letterSvg';

export const MAX_KEPT = 40;
export interface KeptLetter { id: string; text: string; paper: string; layout: Layout; stickers: string[]; keptAt: number }

interface State {
  letters: KeptLetter[];
  /** Ids removed here, so a merge with another device does not bring them back. */
  removed: string[];
  keep: (letter: Omit<KeptLetter, 'id' | 'keptAt'>) => void;
  remove: (id: string) => void;
}

/** Keeping the same letter twice keeps one. */
const same = (a: KeptLetter, b: Omit<KeptLetter, 'id' | 'keptAt'>) =>
  a.text === b.text && a.paper === b.paper && a.stickers.join() === b.stickers.join() && JSON.stringify(a.layout) === JSON.stringify(b.layout);

export const useKeptLetters = create<State>()(persist((set) => ({
  letters: [],
  removed: [],
  keep: (letter) => set((s) => (s.letters.some((l) => same(l, letter)) ? s : { letters: [{ ...letter, text: letter.text.slice(0, 4000), id: `letter-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, keptAt: Date.now() }, ...s.letters].slice(0, MAX_KEPT) })),
  remove: (id) => set((s) => ({ letters: s.letters.filter((l) => l.id !== id), removed: [...s.removed, id].slice(-500) })),
}), { name: 'atlas-letters', storage: createJSONStorage(() => AsyncStorage) }));
