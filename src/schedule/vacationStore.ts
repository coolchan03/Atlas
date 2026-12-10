import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { pauseFromDates, type VacationPause } from './vacation';

/** A saved vacation pause: the dates the person typed, plus the parsed range the runner checks. */
export interface SavedPause extends VacationPause { id: string; from: string; to: string }

interface State {
  pauses: SavedPause[];
  addPause: (from: string, to: string) => SavedPause;
  removePause: (id: string) => void;
}

export const useVacationPauses = create<State>()(persist((set, get) => ({
  pauses: [],
  addPause: (from, to) => {
    const range = pauseFromDates(from.trim(), to.trim());
    const saved: SavedPause = { ...range, id: `${range.start}-${Math.random().toString(36).slice(2, 8)}`, from: from.trim(), to: to.trim() };
    set({ pauses: [...get().pauses, saved] });
    return saved;
  },
  removePause: (id) => set({ pauses: get().pauses.filter((p) => p.id !== id) }),
}), { name: 'atlas-vacation-pauses', storage: createJSONStorage(() => AsyncStorage) }));
