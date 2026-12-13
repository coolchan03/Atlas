/**
 * Sites the person has said Atlas may act on without asking each time ("Always on this site").
 * A grant only covers routine presses. Purchases, payments, deletes, sends and form submits always ask.
 *
 * Separate from that, the person can switch on "submit applications" for one site: Atlas then presses Submit and Apply there
 * without asking. It never presses a payment, purchase, delete, transfer, agree, sign or sign-up button, and every submit is
 * written to a log.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface State {
  /** Host name -> when the person allowed it (ms since epoch). */
  sites: Record<string, number>;
  grant: (host: string) => void;
  revoke: (host: string) => void;
  /** Hosts where the person let Atlas submit applications, with when. */
  applySites: Record<string, number>;
  allowApply: (host: string) => void;
  stopApply: (host: string) => void;
  /** When on, Atlas works on web pages in a hidden page and the Browser screen does not open by itself. */
  hideAgent: boolean;
  setHideAgent: (hide: boolean) => void;
  /** The last submits Atlas made without asking, newest first. */
  submissions: Array<{ host: string; what: string; at: number }>;
  noteSubmission: (host: string, what: string) => void;
}

export const useSiteGrants = create<State>()(persist((set) => ({
  sites: {},
  applySites: {},
  submissions: [],
  hideAgent: false,
  setHideAgent: (hideAgent) => set({ hideAgent }),
  allowApply: (host) => set((s) => ({ applySites: { ...s.applySites, [host]: Date.now() } })),
  stopApply: (host) => set((s) => { const next = { ...s.applySites }; delete next[host]; return { applySites: next }; }),
  noteSubmission: (host, what) => set((s) => ({ submissions: [{ host, what: what.slice(0, 120), at: Date.now() }, ...s.submissions].slice(0, 50) })),
  grant: (host) => set((s) => ({ sites: { ...s.sites, [host]: Date.now() } })),
  revoke: (host) => set((s) => {
    const next = { ...s.sites };
    delete next[host];
    return { sites: next };
  }),
}), {
  name: 'atlas-site-grants',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ sites: s.sites, applySites: s.applySites, submissions: s.submissions, hideAgent: s.hideAgent }),
}));

export const isGranted = (host: string): boolean => host !== '' && host in useSiteGrants.getState().sites;

/**
 * Buttons that spend money, destroy something, sign or agree for the person, or open an account. An application grant never
 * covers these: each still asks.
 */
const NEVER_AUTO = new RegExp([
  'buy|purchase|pay|payment|checkout|check out|order|place order|donate|subscribe|book|reserve|renew|upgrade|deposit|withdraw|send money|tip',
  'delete|remove|transfer|cancel|deactivate|close account',
  'agree|accept|sign|e-?sign|signature|initial|certify|attest|consent',
  'sign up|register|create account|join',
  'sign out|log out',
].map((g) => `\\b(${g})\\b`).join('|'), 'i');

/** Whether Atlas may press this without asking: the host allows applications and the button is not a payment or a delete. */
export function applyAllowed(host: string, label: string, isPassword: boolean): boolean {
  if (!host || isPassword || NEVER_AUTO.test(label)) return false;
  return host in useSiteGrants.getState().applySites;
}
