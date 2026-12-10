/**
 * The source decay monitor's state, kept on the device: whether the link check is switched on, the cited web addresses
 * the person added, and the last result for each. Nothing is fetched unless the check is on.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { checkSourceLinks, httpLinkFetcher, type LinkFetcher, type LinkResult } from './sourceLinkCheck';

interface DecayState {
  /** Off by default: the app makes no network request for links until the person switches the check on. */
  optIn: boolean;
  urls: string[];
  results: Record<string, LinkResult>;
  setOptIn: (on: boolean) => void;
  addUrl: (url: string) => void;
  removeUrl: (url: string) => void;
  /** Checks every saved link. Does nothing while the check is off. Returns how many links were checked. */
  checkAll: (fetchStatus?: LinkFetcher) => Promise<number>;
  /** When the scheduled sweep last ran, in ms. Null until the first sweep. */
  lastSweepAt: number | null;
  /** The scheduled sweep: checks every link at most once a day, and only while the check is on. Returns how many were checked. */
  sweepIfDue: (now: number, fetchStatus?: LinkFetcher) => Promise<number>;
}

export const SWEEP_EVERY_MS = 24 * 60 * 60 * 1000;

export const useSourceDecay = create<DecayState>()(persist((set, get) => ({
  optIn: false,
  urls: [],
  results: {},
  lastSweepAt: null,
  setOptIn: (on) => set({ optIn: on }),
  addUrl: (url) => {
    const next = url.trim();
    if (!next || get().urls.includes(next)) return;
    set({ urls: [...get().urls, next] });
  },
  removeUrl: (url) => set({ urls: get().urls.filter((u) => u !== url) }),
  checkAll: async (fetchStatus = httpLinkFetcher) => {
    if (!get().optIn) return 0;
    const checked = await checkSourceLinks(get().urls, fetchStatus);
    set({ results: Object.fromEntries(checked.map((r) => [r.url, r])) });
    return checked.length;
  },
  sweepIfDue: async (now, fetchStatus = httpLinkFetcher) => {
    const { optIn, urls, lastSweepAt } = get();
    if (!optIn || urls.length === 0) return 0;
    if (lastSweepAt !== null && now - lastSweepAt < SWEEP_EVERY_MS) return 0;
    const checked = await get().checkAll(fetchStatus);
    set({ lastSweepAt: now });
    return checked;
  },
}), {
  name: 'atlas.sourceDecay.v1',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ optIn: s.optIn, urls: s.urls, results: s.results, lastSweepAt: s.lastSweepAt }),
}));
