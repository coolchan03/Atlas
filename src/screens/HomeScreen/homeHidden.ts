import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

/** Home cards the person has dismissed. They stay away until restored from Customize or the small link where they were. */
export type HiddenHome = 'continue-learning' | 'study-card';

interface State {
  hidden: HiddenHome[];
  /** The hidden list before the last change, so one card dismissal or restore can be undone. */
  previous: HiddenHome[] | null;
  hide: (key: HiddenHome) => void;
  show: (key: HiddenHome) => void;
  undo: () => void;
}

export const useHomeHidden = create<State>()(persist((set) => ({
  hidden: [],
  previous: null,
  hide: (key) => set((s) => (s.hidden.includes(key) ? s : { hidden: [...s.hidden, key], previous: s.hidden })),
  show: (key) => set((s) => (s.hidden.includes(key) ? { hidden: s.hidden.filter((k) => k !== key), previous: s.hidden } : s)),
  undo: () => set((s) => (s.previous ? { hidden: s.previous, previous: null } : s)),
}), { name: 'atlas-home-hidden', version: 1, storage: createJSONStorage(() => AsyncStorage), partialize: (s) => ({ hidden: s.hidden }) }));
