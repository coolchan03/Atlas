import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { VacationWord } from './words';

export interface VacationPack { language: string; words: VacationWord[]; madeAt: number }

interface VacationState {
  /** The word list for each language, keyed by the language's name in lower case. */
  packs: Record<string, VacationPack>;
  /** Adds words to a language's list, keeping the ones already there. Returns how many were new. */
  addWords: (language: string, words: VacationWord[]) => number;
}

export const packKey = (language: string) => language.trim().toLocaleLowerCase();

export const useVacation = create<VacationState>()(persist((set, get) => ({
  packs: {},
  addWords: (language, words) => {
    const key = packKey(language);
    const have = get().packs[key]?.words ?? [];
    const known = new Set(have.map((w) => w.en.toLowerCase()));
    const fresh = words.filter((w) => !known.has(w.en.toLowerCase()));
    if (!fresh.length && get().packs[key]) return 0;
    set((s) => ({ packs: { ...s.packs, [key]: { language: language.trim(), words: [...have, ...fresh], madeAt: Date.now() } } }));
    return fresh.length;
  },
}), { name: 'atlas-vacation', storage: createJSONStorage(() => AsyncStorage), partialize: (s) => ({ packs: s.packs }) }));
