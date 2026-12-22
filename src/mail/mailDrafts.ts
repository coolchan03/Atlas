/** Email drafts saved on this device until the person says to send them. Nothing is sent from here. */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface MailDraft {
  id: string;
  to: string;
  cc?: string;
  subject: string;
  body: string;
  inReplyTo?: string;
  references?: string;
  createdAt: number;
}

const MAX_DRAFTS = 30;

interface DraftState {
  drafts: MailDraft[];
  save: (input: Omit<MailDraft, 'id' | 'createdAt'>) => MailDraft;
  remove: (id: string) => void;
  get: (id: string) => MailDraft | undefined;
}

export const useMailDrafts = create<DraftState>()(persist((set, get) => ({
  drafts: [],
  save: (input) => {
    const draft: MailDraft = { ...input, id: `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, createdAt: Date.now() };
    set((s) => ({ drafts: [draft, ...s.drafts].slice(0, MAX_DRAFTS) }));
    return draft;
  },
  remove: (id) => set((s) => ({ drafts: s.drafts.filter((d) => d.id !== id) })),
  get: (id) => get().drafts.find((d) => d.id === id),
}), { name: 'atlas-mail-drafts', storage: createJSONStorage(() => AsyncStorage), partialize: (s) => ({ drafts: s.drafts }) }));
