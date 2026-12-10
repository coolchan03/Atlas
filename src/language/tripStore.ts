import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { TripInput } from './tripPlanner';

/** A saved trip: where and when, how the person travels, their questions, and notes added later. */
export interface SavedTrip extends TripInput {
  id: string;
  notes: string[];
  createdAt: number;
}

interface TripState {
  trips: SavedTrip[];
  addTrip: (input: TripInput) => string;
  addNote: (id: string, note: string) => void;
  removeTrip: (id: string) => void;
}

const newId = () => `trip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export const useTripStore = create<TripState>()(
  persist(
    (set) => ({
      trips: [],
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
