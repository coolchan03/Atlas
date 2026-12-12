import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { JournalEntry } from '../journal/journalParse';
import { summarizeEntry } from '../journal/journalCompact';

/** One saved journal day: the full text stays on the phone, and the short summary is what the model reads. */
export interface StoredEntry { id: string; date: string; text: string; summary: string }

/** The journal the user imported, plus the words and phrases they want tracked (for example "sleep" or "anxious"). */
interface JournalState {
  entries: StoredEntry[];
  tracked: string[];
  importEntries: (incoming: JournalEntry[]) => number;
  addTracked: (term: string) => void;
  removeTracked: (term: string) => void;
  clear: () => void;
}

const MAX_TRACKED = 30;

/** Stable id from the date and the first characters of the text, so importing the same file twice adds nothing. */
function entryId(e: JournalEntry): string {
  let h = 0;
  for (let i = 0; i < e.text.length; i++) h = (h * 31 + e.text.charCodeAt(i)) | 0;
  return `${e.date || 'undated'}-${(h >>> 0).toString(36)}`;
}

export const useJournalStore = create<JournalState>()(persist((set, get) => ({
  entries: [],
  tracked: [],
  importEntries: (incoming) => {
    const known = new Set(get().entries.map(e => e.id));
    const added: StoredEntry[] = [];
    for (const e of incoming) {
      const id = entryId(e);
      if (known.has(id)) continue;
      known.add(id);
      added.push({ id, date: e.date, text: e.text, summary: summarizeEntry(e.text) });
    }
    const entries = [...get().entries, ...added].sort((a, b) => a.date.localeCompare(b.date));
    set({ entries });
    return added.length;
  },
  addTracked: (term) => {
    const clean = term.trim().slice(0, 40);
    if (!clean || get().tracked.some(t => t.toLowerCase() === clean.toLowerCase())) return;
    set({ tracked: [...get().tracked, clean].slice(0, MAX_TRACKED) });
  },
  removeTracked: (term) => set({ tracked: get().tracked.filter(t => t !== term) }),
  clear: () => set({ entries: [] }),
}), {
  name: 'atlas-journal-import',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: s => ({ entries: s.entries, tracked: s.tracked }),
  merge: (saved, current) => {
    const v = (saved ?? {}) as Partial<JournalState>;
    const entries = Array.isArray(v.entries) ? v.entries.filter(e => e && typeof e.id === 'string' && typeof e.text === 'string') : [];
    const tracked = Array.isArray(v.tracked) ? v.tracked.filter((t): t is string => typeof t === 'string') : [];
    return { ...current, entries, tracked };
  },
}));
