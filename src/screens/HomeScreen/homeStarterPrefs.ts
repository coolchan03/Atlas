/**
 * Saved preferences for the Home starter list: favorite templates and the most recently started ones. Stored on the
 * device only; unknown or duplicated ids are dropped on load so an older or hand-edited value cannot break the list.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { isGuidedWorkflowId, type GuidedWorkflowId } from '../../design/guidedWorkflows';

/** The number of recent starters kept, most recent first. */
export const MAX_RECENT_STARTERS = 5;

/** Only real starter ids, in their first-seen order, with no duplicates. */
export function uniqueStarterIds(value: unknown): GuidedWorkflowId[] {
  if (!Array.isArray(value)) return [];
  const out: GuidedWorkflowId[] = [];
  for (const item of value) {
    if (isGuidedWorkflowId(item) && !out.includes(item)) out.push(item);
  }
  return out;
}

/** Reads a saved value into valid favorites and recents. Anything unusable becomes an empty list. */
export function sanitizeStarterPrefs(value: unknown): { favorites: GuidedWorkflowId[]; recents: GuidedWorkflowId[] } {
  const raw = (value && typeof value === 'object' ? value : {}) as { favorites?: unknown; recents?: unknown };
  return {
    favorites: uniqueStarterIds(raw.favorites),
    recents: uniqueStarterIds(raw.recents).slice(0, MAX_RECENT_STARTERS),
  };
}

/** Adds or removes a favorite. Keeps the order in which favorites were added. */
export function toggleFavoriteId(favorites: readonly GuidedWorkflowId[], id: GuidedWorkflowId): GuidedWorkflowId[] {
  return favorites.includes(id) ? favorites.filter((item) => item !== id) : [...favorites, id];
}

/** Puts a starter first in the recent list, once, and drops the oldest beyond the limit. */
export function pushRecentId(recents: readonly GuidedWorkflowId[], id: GuidedWorkflowId): GuidedWorkflowId[] {
  return [id, ...recents.filter((item) => item !== id)].slice(0, MAX_RECENT_STARTERS);
}

interface HomeStarterState {
  favorites: GuidedWorkflowId[];
  recents: GuidedWorkflowId[];
  toggleFavorite: (id: GuidedWorkflowId) => void;
  recordRecent: (id: GuidedWorkflowId) => void;
}

export const useHomeStarters = create<HomeStarterState>()(persist((set) => ({
  favorites: [],
  recents: [],
  toggleFavorite: (id) => set((state) => ({ favorites: toggleFavoriteId(state.favorites, id) })),
  recordRecent: (id) => set((state) => ({ recents: pushRecentId(state.recents, id) })),
}), {
  name: 'atlas-home-starters',
  version: 1,
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (state) => ({ favorites: state.favorites, recents: state.recents }),
  merge: (persisted, current) => ({ ...current, ...sanitizeStarterPrefs(persisted) }),
}));
