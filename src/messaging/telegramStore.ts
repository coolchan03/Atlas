/**
 * Telegram settings. The bot token is kept in the secure store (telegramToken.ts), never here. The paired chat is the only
 * Telegram chat Atlas answers or sends approvals to.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { PendingPairing } from '../pairing/pairingCode';

export interface TelegramState {
  enabled: boolean;
  /** The bot's own name, from getMe, shown on the screen. */
  botName: string | null;
  /** Goes up each time the token is saved or removed, so the running loop restarts with the new token. */
  tokenVersion: number;
  /** The app chat that keeps Telegram questions and answers, once one is made. */
  keepChatId: string | null;
  /** The person's Telegram chat, set when they send the pairing code. */
  chatId: number | null;
  chatName: string | null;
  /** Answer messages sent from Telegram. */
  answer: boolean;
  /** Send questions that wait for a yes (commands, file writes, changes) to Telegram, with buttons. */
  approvals: boolean;
  /** Keep listening while Atlantis is in the background (uses more battery and data; the screen warns about it). */
  alwaysOn: boolean;
  pairing: PendingPairing | null;
  /** The next update to read, so a message is never answered twice. */
  offset: number;
  status: string;
  set: (patch: Partial<Omit<TelegramState, 'set' | 'unpair'>>) => void;
  unpair: () => void;
}

export const useTelegram = create<TelegramState>()(persist((set) => ({
  enabled: false,
  botName: null,
  tokenVersion: 0,
  keepChatId: null,
  chatId: null,
  chatName: null,
  answer: true,
  approvals: true,
  alwaysOn: false,
  pairing: null,
  offset: 0,
  status: '',
  set: (patch) => set((s) => {
    const botName = patch.botName !== undefined ? patch.botName : s.botName;
    // Telegram cannot be switched on until a checked bot token has given the bot a name.
    return patch.enabled === true && !botName ? { ...patch, enabled: false } : patch;
  }),
  unpair: () => set({ chatId: null, chatName: null, pairing: null }),
}), {
  name: 'atlas-telegram',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ enabled: s.enabled, botName: s.botName, tokenVersion: s.tokenVersion, keepChatId: s.keepChatId, chatId: s.chatId, chatName: s.chatName, answer: s.answer, approvals: s.approvals, alwaysOn: s.alwaysOn, offset: s.offset }),
}));
