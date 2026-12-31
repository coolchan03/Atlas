/**
 * What a person has typed into a long box is theirs until they are done with it. This keeps it on the device so that
 * leaving a screen does not lose it, and remembers the last few things they ran so they can use one again.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export const RECENT_LIMIT = 5;
const DRAFT_CHARS = 8000;

interface KeptState {
  drafts: Record<string, string>;
  recents: Record<string, string[]>;
  setDraft: (key: string, text: string) => void;
  remember: (list: string, text: string) => void;
  forget: (list: string) => void;
}

export const useKept = create<KeptState>()(persist((set) => ({
  drafts: {},
  recents: {},
  setDraft: (key, text) => set((state) => {
    const drafts = { ...state.drafts };
    if (text) drafts[key] = text.slice(0, DRAFT_CHARS); else delete drafts[key];
    return { drafts };
  }),
  remember: (list, text) => set((state) => {
    const entry = text.trim().slice(0, DRAFT_CHARS);
    if (!entry) return state;
    const rest = (state.recents[list] ?? []).filter((item) => item !== entry);
    return { recents: { ...state.recents, [list]: [entry, ...rest].slice(0, RECENT_LIMIT) } };
  }),
  forget: (list) => set((state) => {
    const recents = { ...state.recents };
    delete recents[list];
    return { recents };
  }),
}), { name: 'atlas-kept-text', version: 1, storage: createJSONStorage(() => AsyncStorage), partialize: (s) => ({ drafts: s.drafts, recents: s.recents }) }));

/** `useState` for a text box that survives leaving the screen. Text handed to the screen wins over what was kept. */
export function useKeptText(key: string, given = ''): [string, (next: string | ((previous: string) => string)) => void] {
  const [value, setValue] = useState(() => given || useKept.getState().drafts[key] || '');
  const current = useRef(value);
  current.current = value;
  const set = useCallback((next: string | ((previous: string) => string)) => {
    const text = typeof next === 'function' ? next(current.current) : next;
    current.current = text;
    setValue(text);
    useKept.getState().setDraft(key, text);
  }, [key]);
  // On a cold start the storage can arrive after the screen; fill the box only if nothing has been typed yet.
  useEffect(() => useKept.persist?.onFinishHydration(() => {
    if (!current.current) setValue(useKept.getState().drafts[key] ?? '');
  }), [key]);
  return [value, set];
}
