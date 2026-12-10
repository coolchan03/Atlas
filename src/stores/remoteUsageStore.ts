import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

/** Tokens and time for one remote reply. Tokens are estimates unless the server reported usage. */
export interface UsageEntry {
  id: string;
  conversationId: string;
  projectId?: string;
  at: number;
  inputTokens: number;
  outputTokens: number;
  costUnits: number;
  durationMs: number;
}

export interface UsageSettings {
  /** Monthly spend cap in the user's own currency units. 0 means no cap. */
  monthlyCap: number;
  /** Price per million input tokens, in the same units. */
  inputPricePerMTok: number;
  /** Price per million output tokens, in the same units. */
  outputPricePerMTok: number;
}

export const DEFAULT_USAGE_SETTINGS: UsageSettings = { monthlyCap: 0, inputPricePerMTok: 0, outputPricePerMTok: 0 };

/** Kept to the most recent entries; the monthly total only needs the current month. */
export const USAGE_LOG_LIMIT = 2000;

interface RemoteUsageState {
  entries: UsageEntry[];
  settings: UsageSettings;
  append: (entry: UsageEntry) => void;
  setSettings: (patch: Partial<UsageSettings>) => void;
}

export const useRemoteUsageStore = create<RemoteUsageState>()(persist((set) => ({
  entries: [],
  settings: DEFAULT_USAGE_SETTINGS,
  append: (entry) => set((s) => ({ entries: [...s.entries, entry].slice(-USAGE_LOG_LIMIT) })),
  setSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
}), {
  name: 'atlas-remote-usage',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ entries: s.entries, settings: s.settings }),
  merge: (saved, current) => ({ ...current, ...(saved as Partial<RemoteUsageState>), settings: { ...DEFAULT_USAGE_SETTINGS, ...((saved as Partial<RemoteUsageState>)?.settings ?? {}) } }),
}));
