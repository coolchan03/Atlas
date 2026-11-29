import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Mode, Place } from './trip';

interface TripPhrase { id: string; text: string; translation: string }
interface PackItem { id: string; text: string; done: boolean }
/** One trip: where it goes (the language spoken and the money used), the phrases translated for it and what to pack. */
export interface Trip {
  id: string; name: string; language: string; currency: string; home: string; phrases: TripPhrase[]; packing: PackItem[];
  /** The itinerary planner (all optional, so trips saved before it still load). */
  destination?: { name: string; lat: number; lon: number }; days?: number; mode?: Mode; startHour?: number; endHour?: number; month?: number; activities?: string[]; places?: Place[];
}

/** What most trips need; the person adds and removes their own. */
export const STARTER_PACKING = ['Passport or ID', 'Tickets and bookings (also saved offline)', 'Phone charger and a power bank', 'Plug adapter', 'Medicines and a copy of the prescriptions', 'Some cash in the local money', 'A bank card that works abroad', 'Comfortable shoes', 'Offline maps downloaded', 'Insurance details'];
/** The phrases most trips need, in the person's own language; each is translated for the trip's language. */
export const BASIC_PHRASES = ['Hello', 'Thank you', 'Please', 'Excuse me', 'Where is the bathroom?', 'How much does this cost?', 'I do not understand', 'Do you speak English?', 'I need a doctor', 'Please help me'];

const id = (): string => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

interface TripState {
  trips: Trip[];
  activeId: string | null;
  start: (name: string, language: string, currency: string) => string;
  select: (id: string) => void;
  update: (id: string, patch: Partial<Pick<Trip, 'name' | 'language' | 'currency' | 'home' | 'destination' | 'days' | 'mode' | 'startHour' | 'endHour' | 'month' | 'activities'>>) => void;
  addPlace: (tripId: string, p: Omit<Place, 'id'>) => void;
  removePlace: (tripId: string, placeId: string) => void;
  /** Adds packing items that are not on the list yet (matched by text, ignoring case); returns how many were new. */
  addPackMany: (tripId: string, items: string[]) => number;
  remove: (id: string) => void;
  addPhrase: (tripId: string, text: string, translation: string) => void;
  removePhrase: (tripId: string, phraseId: string) => void;
  addPack: (tripId: string, text: string) => void;
  togglePack: (tripId: string, itemId: string) => void;
  removePack: (tripId: string, itemId: string) => void;
}

const edit = (trips: Trip[], tripId: string, fn: (t: Trip) => Trip): Trip[] => trips.map((t) => (t.id === tripId ? fn(t) : t));

export const useTrips = create<TripState>()(persist((set, get) => ({
  trips: [], activeId: null,
  start: (name, language, currency) => {
    const trip: Trip = { id: id(), name: name.trim().slice(0, 40) || 'My trip', language, currency, home: 'USD', phrases: [], packing: STARTER_PACKING.map((text, i) => ({ id: `p${i}`, text, done: false })) };
    set((s) => ({ trips: [trip, ...s.trips].slice(0, 20), activeId: trip.id }));
    return trip.id;
  },
  select: (activeId) => set({ activeId }),
  addPlace: (tripId, p) => set((s) => ({ trips: edit(s.trips, tripId, (t) => ((t.places ?? []).length >= 60 || (t.places ?? []).some((x) => x.name.toLowerCase() === p.name.toLowerCase()) ? t : { ...t, places: [...(t.places ?? []), { ...p, name: p.name.trim().slice(0, 60), id: id() }] })) })),
  removePlace: (tripId, placeId) => set((s) => ({ trips: edit(s.trips, tripId, (t) => ({ ...t, places: (t.places ?? []).filter((p) => p.id !== placeId) })) })),
  addPackMany: (tripId, items) => {
    const have = new Set((get().trips.find((t) => t.id === tripId)?.packing ?? []).map((p) => p.text.toLowerCase()));
    const fresh = [...new Set(items)].filter((x) => !have.has(x.toLowerCase()));
    if (fresh.length) set((s) => ({ trips: edit(s.trips, tripId, (t) => ({ ...t, packing: [...t.packing, ...fresh.map((text) => ({ id: id(), text: text.slice(0, 80), done: false }))] })) }));
    return fresh.length;
  },
  update: (tripId, patch) => set((s) => ({ trips: edit(s.trips, tripId, (t) => ({ ...t, ...patch })) })),
  remove: (tripId) => set((s) => { const trips = s.trips.filter((t) => t.id !== tripId); return { trips, activeId: s.activeId === tripId ? trips[0]?.id ?? null : s.activeId }; }),
  addPhrase: (tripId, text, translation) => set((s) => ({ trips: edit(s.trips, tripId, (t) => (t.phrases.some((p) => p.text.toLowerCase() === text.toLowerCase()) ? t : { ...t, phrases: [...t.phrases, { id: id(), text, translation }] })) })),
  removePhrase: (tripId, phraseId) => set((s) => ({ trips: edit(s.trips, tripId, (t) => ({ ...t, phrases: t.phrases.filter((p) => p.id !== phraseId) })) })),
  addPack: (tripId, text) => set((s) => ({ trips: edit(s.trips, tripId, (t) => ({ ...t, packing: [...t.packing, { id: id(), text: text.trim().slice(0, 80), done: false }] })) })),
  togglePack: (tripId, itemId) => set((s) => ({ trips: edit(s.trips, tripId, (t) => ({ ...t, packing: t.packing.map((p) => (p.id === itemId ? { ...p, done: !p.done } : p)) })) })),
  removePack: (tripId, itemId) => set((s) => ({ trips: edit(s.trips, tripId, (t) => ({ ...t, packing: t.packing.filter((p) => p.id !== itemId) })) })),
}), { name: 'atlas-trips', version: 1, storage: createJSONStorage(() => AsyncStorage), partialize: ({ trips, activeId }) => ({ trips, activeId }) }));
