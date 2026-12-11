import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AnswerStrictness } from './shortAnswer';

/**
 * How closely a typed answer must match the key's words: "strict" needs the exact words, "loose" accepts close spellings and
 * word forms. One setting for every practice and square check, so the same answer gets the same verdict everywhere.
 */
interface State {
  strictness: AnswerStrictness;
  setStrictness: (value: AnswerStrictness) => void;
}

export const useAnswerStrictness = create<State>()(persist((set) => ({
  strictness: 'strict',
  setStrictness: (value) => set({ strictness: value === 'loose' ? 'loose' : 'strict' }),
}), { name: 'atlas-answer-strictness', storage: createJSONStorage(() => AsyncStorage) }));
