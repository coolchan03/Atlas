import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { generateId } from '../utils/generateId';
import { MAX_PROMPTS, normalizePrompts, validatedPrompt, type PromptDraft, type SavedPrompt } from './policy';

interface PromptLibraryState {
  prompts: SavedPrompt[];
  save: (draft: PromptDraft) => string;
  remove: (id: string) => void;
}
/** Templates are explicitly authored here; chat contents and drafts are never saved automatically. */
export const usePromptLibrary = create<PromptLibraryState>()(persist((set, get) => ({
  prompts: [],
  save: draft => {
    const clean = validatedPrompt(draft);
    const prompts = get().prompts;
    const old = draft.id ? prompts.find(p => p.id === draft.id) : undefined;
    if (draft.id && !old) throw new Error('This saved prompt no longer exists.');
    if (!old && prompts.length >= MAX_PROMPTS) throw new Error('Remove a saved prompt before adding another.');
    const id = old?.id ?? generateId();
    const updatedAt = Math.max(Date.now(), (old?.updatedAt ?? 0) + 1);
    set({ prompts: [{ id, ...clean, updatedAt }, ...prompts.filter(p => p.id !== id)] });
    return id;
  },
  remove: id => set(s => ({ prompts: s.prompts.filter(p => p.id !== id) })),
}), {
  name: 'atlas-saved-prompts',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: s => ({ prompts: s.prompts }),
  merge: (persisted, current) => ({ ...current, prompts: normalizePrompts((persisted as Partial<PromptLibraryState> | undefined)?.prompts) }),
}));
