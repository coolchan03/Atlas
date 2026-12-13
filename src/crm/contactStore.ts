import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { logContact, newContact, type Contact } from './contacts';

export const MAX_CONTACTS = 500;

interface ContactState {
  contacts: Contact[];
  add: (c: Contact) => boolean;
  update: (id: string, patch: Partial<Contact>) => void;
  log: (id: string, note: string) => void;
  remove: (id: string) => void;
}

export const useContacts = create<ContactState>()(persist((set, get) => ({
  contacts: [],
  add: (c) => { if (get().contacts.length >= MAX_CONTACTS) return false; set((s) => ({ contacts: [...s.contacts, c] })); return true; },
  update: (id, patch) => set((s) => ({ contacts: s.contacts.map((c) => (c.id === id ? { ...c, ...patch, id } : c)) })),
  log: (id, note) => set((s) => ({ contacts: s.contacts.map((c) => (c.id === id ? logContact(c, note) : c)) })),
  remove: (id) => set((s) => ({ contacts: s.contacts.filter((c) => c.id !== id) })),
}), { name: 'atlas-contacts', storage: createJSONStorage(() => AsyncStorage) }));

export { newContact };
