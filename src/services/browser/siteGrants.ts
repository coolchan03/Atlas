/**
 * Sites the person has said Atlas may act on without asking each time ("Always on this site").
 * A grant only covers routine presses. Purchases, payments, deletes, sends and form submits always ask.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface State {
  /** Host name -> when the person allowed it (ms since epoch). */
  sites: Record<string, number>;
  grant: (host: string) => void;
  revoke: (host: string) => void;
}

export const useSiteGrants = create<State>()(persist((set) => ({
  sites: {},
  grant: (host) => set((s) => ({ sites: { ...s.sites, [host]: Date.now() } })),
  revoke: (host) => set((s) => {
    const next = { ...s.sites };
    delete next[host];
    return { sites: next };
  }),
}), {
  name: 'atlas-site-grants',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ sites: s.sites }),
}));

export const isGranted = (host: string): boolean => host !== '' && host in useSiteGrants.getState().sites;
