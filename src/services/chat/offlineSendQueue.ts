/**
 * Messages sent while no model is selected. They are kept (on the phone, across restarts) and sent in order once a model is
 * selected, in the chat they were written in. Only text is kept: an attachment still gets the "select a model" alert.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { localUniqueId } from '../../utils/uniqueId';

export interface QueuedSend { id: string; conversationId: string; text: string }

interface QueueState {
  items: QueuedSend[];
  add: (conversationId: string, text: string) => void;
  /** Removes and returns the oldest message queued for this chat, or null when there is none. */
  takeFor: (conversationId: string) => QueuedSend | null;
  /** Drops messages whose chat no longer exists (the chat was deleted). */
  keepOnly: (existingConversationIds: ReadonlySet<string>) => void;
}

export const useOfflineSendQueue = create<QueueState>()(persist((set, get) => ({
  items: [],
  add: (conversationId, text) => set((s) => ({ items: [...s.items, { id: localUniqueId('queued'), conversationId, text }] })),
  takeFor: (conversationId) => {
    const next = get().items.find((i) => i.conversationId === conversationId);
    if (!next) return null;
    set((s) => ({ items: s.items.filter((i) => i.id !== next.id) }));
    return next;
  },
  keepOnly: (existing) => {
    const kept = get().items.filter((i) => existing.has(i.conversationId));
    if (kept.length !== get().items.length) set({ items: kept });
  },
}), {
  name: 'atlas-offline-sends',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ items: s.items }),
}));
