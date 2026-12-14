/** The practice's clients and settings, kept on the device. */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Client } from './clients';
import { DEFAULT_LETTER_TEMPLATE } from './practiceKit';

export const MAX_CLIENTS = 500;

interface PracticeState {
  clients: Client[];
  business: string;
  letterTemplate: string;
  /** Setup checklist items ticked off. */
  setupDone: string[];
  /** Who the person wants as clients, in their words, for outreach drafts. */
  idealClient: string;
  add: (c: Client) => boolean;
  put: (c: Client) => void;
  remove: (id: string) => void;
  set: (patch: Partial<Pick<PracticeState, 'business' | 'letterTemplate' | 'idealClient' | 'setupDone'>>) => void;
}

export const usePractice = create<PracticeState>()(persist((set, get) => ({
  clients: [], business: '', letterTemplate: DEFAULT_LETTER_TEMPLATE, setupDone: [], idealClient: '',
  add: (c) => { if (get().clients.length >= MAX_CLIENTS) return false; set((s) => ({ clients: [c, ...s.clients] })); return true; },
  put: (c) => set((s) => ({ clients: s.clients.map((x) => (x.id === c.id ? c : x)) })),
  remove: (id) => set((s) => ({ clients: s.clients.filter((c) => c.id !== id) })),
  set: (patch) => set(patch),
}), {
  name: 'atlas-practice', storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ clients: s.clients, business: s.business, letterTemplate: s.letterTemplate, setupDone: s.setupDone, idealClient: s.idealClient }),
}));
