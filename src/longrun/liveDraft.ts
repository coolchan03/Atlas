import { create } from 'zustand';

/** Transient model output. Never persisted or appended to the chat before validation. */
interface DraftState {
  drafts: Record<string, string>;
  setDraft: (id: string, text: string) => void;
  clearDraft: (id: string) => void;
}

export const useLongRunDraft = create<DraftState>((set) => ({
  drafts: {},
  setDraft: (id, text) => set((s) => ({ drafts: { ...s.drafts, [id]: text.slice(-1200) } })),
  clearDraft: (id) => set((s) => {
    if (!(id in s.drafts)) return s;
    const drafts = { ...s.drafts };
    delete drafts[id];
    return { drafts };
  }),
}));
