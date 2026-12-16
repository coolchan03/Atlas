/**
 * Messages sent while no model is selected. They are kept (on the phone, across restarts) and sent in order once a model is
 * selected, in the chat they were written in. Only text is kept: an attachment still gets the "select a model" alert.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { localUniqueId } from '../../utils/uniqueId';
import { isSessionOnlyChat } from '../tools/chatPrivacy';

export interface QueuedSend { id: string; conversationId: string; text: string }

interface QueueState {
  items: QueuedSend[];
  add: (conversationId: string, text: string) => boolean;
  /** The oldest message queued for this chat that is not in `skip`, or null. Does not remove it: it leaves the queue only once sent. */
  nextFor: (conversationId: string, skip: ReadonlySet<string>) => QueuedSend | null;
  /** Removes a message once it has been sent. */
  remove: (id: string) => void;
  /** Drops every queued message for one chat (the chat was deleted). */
  removeChat: (conversationId: string) => void;
  /** Drops messages whose chat no longer exists (the chat was deleted). */
  keepOnly: (existingConversationIds: ReadonlySet<string>) => void;
  /** Removes legacy persisted entries that now belong to a private or protected chat. */
  clearSessionOnly: () => void;
}

export const useOfflineSendQueue = create<QueueState>()(persist((set, get) => ({
  items: [],
  add: (conversationId, text) => {
    if (isSessionOnlyChat(conversationId)) return false;
    set((s) => ({ items: [...s.items, { id: localUniqueId('queued'), conversationId, text }] }));
    return true;
  },
  nextFor: (conversationId, skip) => {
    if (isSessionOnlyChat(conversationId)) {
      get().removeChat(conversationId);
      return null;
    }
    return get().items.find((i) => i.conversationId === conversationId && !skip.has(i.id)) ?? null;
  },
  remove: (id) => set((s) => ({ items: s.items.filter((i) => i.id !== id) })),
  removeChat: (conversationId) => set((s) => ({ items: s.items.filter((i) => i.conversationId !== conversationId) })),
  keepOnly: (existing) => {
    const kept = get().items.filter((i) => existing.has(i.conversationId));
    if (kept.length !== get().items.length) set({ items: kept });
  },
  clearSessionOnly: () => set((s) => ({ items: s.items.filter((item) => !isSessionOnlyChat(item.conversationId)) })),
}), {
  name: 'atlas-offline-sends',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ items: s.items.filter((item) => !isSessionOnlyChat(item.conversationId)) }),
  onRehydrateStorage: () => (state) => state?.clearSessionOnly(),
}));
