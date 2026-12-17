import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { isSessionOnlyChat } from '../services/tools/chatPrivacy';

/**
 * One line per message that left the phone for a remote model. It holds the destination and the
 * shape of what was sent (counts only), never the text, so the log itself is not a second copy of the chat.
 */
export interface PrivacyLogEntry {
  id: string;
  conversationId: string;
  sentAt: number;
  serverName: string;
  destination: string;
  modelId: string;
  messageCount: number;
  characterCount: number;
  imageCount: number;
  /** Transmission metadata from an incognito or protected chat stays in this session only. */
  ephemeral?: boolean;
}

/** Kept small: the newest entries are what a person checks. */
export const PRIVACY_LOG_LIMIT = 500;

interface PrivacyLogState {
  entries: PrivacyLogEntry[];
  append: (entry: PrivacyLogEntry) => void;
  forgetChat: (conversationId: string) => void;
  clearSessionOnly: () => void;
}

export function persistentPrivacyLogEntries(entries: PrivacyLogEntry[]): PrivacyLogEntry[] {
  return entries.filter((entry) => !entry.ephemeral && !isSessionOnlyChat(entry.conversationId));
}

export const usePrivacyLogStore = create<PrivacyLogState>()(persist((set) => ({
  entries: [],
  append: (entry) => set((s) => ({ entries: [...s.entries, entry].slice(-PRIVACY_LOG_LIMIT) })),
  forgetChat: (conversationId) => set((s) => ({ entries: s.entries.filter((entry) => entry.conversationId !== conversationId) })),
  clearSessionOnly: () => set((s) => ({ entries: persistentPrivacyLogEntries(s.entries) })),
}), {
  name: 'atlas-privacy-log',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ entries: persistentPrivacyLogEntries(s.entries) }),
  onRehydrateStorage: () => (state) => state?.clearSessionOnly(),
}));
