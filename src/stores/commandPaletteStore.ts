import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { cleanCommandRoutes, recentCommand, toggleCommandRoute } from '../search/commandPalette';

interface State {
  favorites: string[];
  recent: string[];
  toggle: (route: string) => void;
  visited: (route: string) => void;
  clearRecent: () => void;
}
export const useCommandPalette = create<State>()(persist(set => ({
  favorites: [],
  recent: [],
  toggle: route => set(s => ({ favorites: toggleCommandRoute(s.favorites, route) })),
  visited: route => set(s => ({ recent: recentCommand(s.recent, route) })),
  clearRecent: () => set({ recent: [] }),
}), {
  name: 'atlas-command-palette',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: s => ({ favorites: s.favorites, recent: s.recent }),
  merge: (saved, current) => {
    const s = saved as Partial<State> | undefined;
    return { ...current, favorites: cleanCommandRoutes(s?.favorites), recent: cleanCommandRoutes(s?.recent) };
  },
}));
