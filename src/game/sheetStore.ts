import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { newSheet, type Sheet } from './sheet';

export const MAX_SHEETS = 30;

interface SheetState {
  sheets: Sheet[];
  /** The sheet for a game, made on first use. Returns null when the list is full and the game is new. */
  ensure: (game: string, character?: string) => Sheet | null;
  put: (sheet: Sheet) => void;
  remove: (game: string) => void;
}

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

export const useGameSheets = create<SheetState>()(persist((set, get) => ({
  sheets: [],
  ensure: (game, character) => {
    const found = get().sheets.find((s) => same(s.game, game));
    if (found) return found;
    if (!game.trim() || get().sheets.length >= MAX_SHEETS) return null;
    const made = newSheet(game, character);
    set((s) => ({ sheets: [...s.sheets, made] }));
    return made;
  },
  put: (sheet) => set((s) => ({ sheets: s.sheets.map((x) => (same(x.game, sheet.game) ? sheet : x)) })),
  remove: (game) => set((s) => ({ sheets: s.sheets.filter((x) => !same(x.game, game)) })),
}), { name: 'atlas-game-sheets', storage: createJSONStorage(() => AsyncStorage) }));
