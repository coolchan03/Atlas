/**
 * Chat channel settings: which channels are on, the channel IDs or bridge address, who may send messages,
 * and where each channel is in its feed. Tokens live in the secure store (secrets.ts), never here.
 * An empty allowlist answers nobody: only chats the person adds are ever answered.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { ChannelId } from './types';

export interface ChannelEntry {
  enabled: boolean;
  /** Channel ID (Discord, Slack), phone number ID (WhatsApp) or bridge address (Signal). */
  target: string;
  /** Signal account number in international form. Empty for the other channels. */
  account: string;
  /** Chat IDs or phone numbers allowed to talk to Atlantis. Strangers get no reply. */
  allowed: string[];
  /** The last message read, so a message is never answered twice. */
  cursor: string;
  /** The last connection note shown to the person. Not saved. */
  status: string;
}

export type ChannelEntries = Record<ChannelId, ChannelEntry>;

const CHANNELS: ChannelId[] = ['discord', 'slack', 'whatsapp', 'signal'];

const emptyEntry = (): ChannelEntry => ({ enabled: false, target: '', account: '', allowed: [], cursor: '', status: '' });

const emptyEntries = (): ChannelEntries => ({
  discord: emptyEntry(), slack: emptyEntry(), whatsapp: emptyEntry(), signal: emptyEntry(),
});

function tidyPatch(patch: Partial<Omit<ChannelEntry, 'status'>>): Partial<Omit<ChannelEntry, 'status'>> {
  const out: Partial<Omit<ChannelEntry, 'status'>> = {};
  if (patch.enabled !== undefined) out.enabled = patch.enabled;
  if (patch.target !== undefined) out.target = patch.target.trim();
  if (patch.account !== undefined) out.account = patch.account.trim();
  if (patch.allowed !== undefined) out.allowed = patch.allowed.map((entry) => entry.trim()).filter(Boolean);
  if (patch.cursor !== undefined) out.cursor = patch.cursor;
  return out;
}

export interface ChannelsState {
  /** Answer messages sent from a channel. */
  answer: boolean;
  /** Goes up when a token is saved or removed, so a running loop restarts with the new token. */
  secretVersion: number;
  entries: ChannelEntries;
  patch: (channel: ChannelId, patch: Partial<Omit<ChannelEntry, 'status'>>) => void;
  setCursor: (channel: ChannelId, cursor: string) => void;
  setStatus: (channel: ChannelId, status: string) => void;
  setAnswer: (answer: boolean) => void;
  bumpSecretVersion: () => void;
}

function mergeEntries(persisted: unknown, current: ChannelEntries): ChannelEntries {
  const saved = (persisted as ChannelEntries | undefined) ?? undefined;
  if (!saved) return current;
  const out = { ...current };
  for (const channel of CHANNELS) out[channel] = { ...current[channel], ...(saved[channel] ?? {}), status: current[channel].status };
  return out;
}

export const useChannels = create<ChannelsState>()(persist((set) => ({
  answer: true,
  secretVersion: 0,
  entries: emptyEntries(),
  patch: (channel, patch) => set((s) => ({
    entries: { ...s.entries, [channel]: { ...s.entries[channel], ...tidyPatch(patch) } },
  })),
  setCursor: (channel, cursor) => set((s) => ({
    entries: { ...s.entries, [channel]: { ...s.entries[channel], cursor } },
  })),
  setStatus: (channel, status) => set((s) => ({
    entries: { ...s.entries, [channel]: { ...s.entries[channel], status } },
  })),
  setAnswer: (answer) => set({ answer }),
  bumpSecretVersion: () => set((s) => ({ secretVersion: s.secretVersion + 1 })),
}), {
  name: 'atlas-channels',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({
    answer: s.answer,
    secretVersion: s.secretVersion,
    entries: Object.fromEntries(CHANNELS.map((channel) => {
      const { status: _status, ...rest } = s.entries[channel];
      return [channel, rest];
    })),
  }),
  merge: (persisted, current) => {
    const saved = persisted as Partial<ChannelsState> | undefined;
    return {
      ...current,
      answer: saved?.answer ?? current.answer,
      secretVersion: saved?.secretVersion ?? current.secretVersion,
      entries: mergeEntries(saved?.entries, current.entries),
    };
  },
}));
