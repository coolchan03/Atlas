import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { TripInput } from './tripPlanner';
import type { TripLevel } from './tripBoard';

/** A saved trip: where and when, how the person travels, their questions, and notes added later. */
export interface SavedTrip extends TripInput {
  id: string;
  notes: string[];
  createdAt: number;
  /** The answer to how much the person knows; unset until they answer the question. */
  level?: TripLevel;
}

interface TripState {
  trips: SavedTrip[];
  /** The trip whose board replaces the regular course while it is set. */
  activeId: string | null;
  /** Board squares finished, as trip keys (see tripBoard.ts). */
  done: string[];
  setActive: (id: string | null) => void;
  setLevel: (id: string, level: TripLevel | undefined) => void;
  markDone: (key: string) => void;
  addTrip: (input: TripInput) => string;
  addNote: (id: string, note: string) => void;
  removeTrip: (id: string) => void;
}

const newId = () => `trip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export const useTripStore = create<TripState>()(
  persist(
    (set) => ({
      trips: [],
      activeId: null,
      done: [],
      setActive: (id) => set({ activeId: id }),
      setLevel: (id, level) => set((s) => ({ trips: s.trips.map((t) => (t.id === id ? { ...t, level } : t)) })),
      markDone: (key) => set((s) => (s.done.includes(key) ? s : { done: [...s.done, key] })),
      addTrip: (input) => {
        const id = newId();
        const trip: SavedTrip = { ...input, id, notes: [], createdAt: Date.now() };
        set((s) => ({ trips: [trip, ...s.trips] }));
        return id;
      },
      addNote: (id, note) => {
        const text = note.trim();
        if (!text) return;
        set((s) => ({ trips: s.trips.map((t) => (t.id === id ? { ...t, notes: [...t.notes, text] } : t)) }));
      },
      removeTrip: (id) => set((s) => ({ trips: s.trips.filter((t) => t.id !== id) })),
    }),
    { name: 'atlas-language-trips', storage: createJSONStorage(() => AsyncStorage) },
  ),
);
