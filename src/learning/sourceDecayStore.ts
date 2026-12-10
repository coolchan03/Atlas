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
}

export const useSourceDecay = create<DecayState>()(persist((set, get) => ({
  optIn: false,
  urls: [],
  results: {},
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
}), {
  name: 'atlas.sourceDecay.v1',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ optIn: s.optIn, urls: s.urls, results: s.results }),
}));
