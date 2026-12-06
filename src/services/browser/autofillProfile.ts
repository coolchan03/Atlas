/** The details the person keeps for filling in web forms. Set in Settings > Autofill profile; never sent anywhere by itself. */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const PROFILE_KEYS = ['name', 'email', 'phone', 'address', 'city', 'postcode'] as const;
export type ProfileKey = typeof PROFILE_KEYS[number];
export type AutofillProfile = Record<ProfileKey, string>;

export const PROFILE_LABELS: Record<ProfileKey, string> = {
  name: 'Full name', email: 'Email', phone: 'Phone', address: 'Street address', city: 'City', postcode: 'Postcode or ZIP',
};

const EMPTY: AutofillProfile = { name: '', email: '', phone: '', address: '', city: '', postcode: '' };

interface ProfileState {
  profile: AutofillProfile;
  setField: (key: ProfileKey, value: string) => void;
}

export const useAutofillProfile = create<ProfileState>()(persist((set) => ({
  profile: EMPTY,
  setField: (key, value) => set((s) => ({ profile: { ...s.profile, [key]: value.slice(0, 200) } })),
}), {
  name: 'atlas-autofill',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ profile: s.profile }),
}));
