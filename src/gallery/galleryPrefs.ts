/** Starred pictures and the sort order are remembered; the search and filters last while the gallery is open. */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface GalleryFilters { query: string; project: string | null; favoritesOnly: boolean }
export const NO_FILTERS: GalleryFilters = { query: '', project: null, favoritesOnly: false };

interface State extends GalleryFilters {
  favorites: string[];
  oldestFirst: boolean;
  toggleFavorite: (id: string) => void;
  set: (patch: Partial<GalleryFilters & { oldestFirst: boolean }>) => void;
}

export const useGalleryPrefs = create<State>()(persist((set) => ({
  ...NO_FILTERS,
  favorites: [],
  oldestFirst: false,
  toggleFavorite: (id) => set((s) => ({ favorites: s.favorites.includes(id) ? s.favorites.filter((x) => x !== id) : [...s.favorites, id] })),
  set: (patch) => set(patch),
}), { name: 'atlas-gallery-prefs', version: 1, storage: createJSONStorage(() => AsyncStorage), partialize: (s) => ({ favorites: s.favorites, oldestFirst: s.oldestFirst }) }));
