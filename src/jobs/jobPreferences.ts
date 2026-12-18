/**
 * What the person wants from a job: pay, role, place and the way they work. Stored on the device and read by the
 * job chat and the matching roles list. Pure parts only; the store and the screen are separate.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type WorkPlace = 'remote' | 'hybrid' | 'onsite';

export interface JobPreferences {
  /** Lowest yearly pay the person will take, in their own currency; empty when not said. */
  minimumPay: string;
  roles: string;
  locations: string;
  places: WorkPlace[];
}

export const EMPTY_PREFERENCES: JobPreferences = { minimumPay: '', roles: '', locations: '', places: [] };

export const WORK_PLACE_LABEL: Record<WorkPlace, string> = { remote: 'Remote', hybrid: 'Hybrid', onsite: 'On site' };

interface PreferencesState {
  preferences: JobPreferences;
  save: (next: JobPreferences) => void;
}

export const useJobPreferences = create<PreferencesState>()(persist((set) => ({
  preferences: EMPTY_PREFERENCES,
  save: (next) => set({ preferences: next }),
}), { name: 'atlas-job-preferences', storage: createJSONStorage(() => AsyncStorage) }));

/** Turns one way of working on or off. Keeps the order the person picked them in. */
export function togglePlace(places: WorkPlace[], place: WorkPlace): WorkPlace[] {
  return places.includes(place) ? places.filter((p) => p !== place) : [...places, place];
}

/** True when the preferences say enough to look for roles: at least one role or place. */
export function hasEnoughToMatch(p: JobPreferences): boolean {
  return p.roles.trim().length > 0 || p.places.length > 0;
}
