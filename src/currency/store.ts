import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Rates } from './convert';

/** The converter's choices, the last rates fetched (with their date) and the rates the person typed for a pair. Rates stay on the phone. */
interface CurrencyState {
  from: string;
  to: string;
  amount: string;
  rates: Rates;
  /** The day the rates are for ("2026-11-23"), or null before the first update. */
  date: string | null;
  /** A rate typed for one pair, by "USD>EUR". */
  own: Record<string, number>;
  /** Pairs used before this one, newest first, as "USD>EUR". */
  recent: string[];
  set: (patch: Partial<Pick<CurrencyState, 'from' | 'to' | 'amount'>>) => void;
  setRates: (rates: Rates, date: string) => void;
  setOwn: (pair: string, rate: number | null) => void;
  swap: () => void;
}

const RECENT_PAIRS = 3;
/** The list with the pair being left put first, and the one being picked taken out. */
const leaving = (recent: string[], old: string, next: string): string[] =>
  [old, ...recent].filter((p, i, all) => p !== next && all.indexOf(p) === i).slice(0, RECENT_PAIRS);

export const useCurrency = create<CurrencyState>()(persist((set) => ({
  from: 'USD', to: 'EUR', amount: '100', rates: {}, date: null, own: {}, recent: [],
  set: (patch) => set((s) => {
    const next = `${patch.from ?? s.from}>${patch.to ?? s.to}`;
    return next === `${s.from}>${s.to}` ? patch : { ...patch, recent: leaving(s.recent, `${s.from}>${s.to}`, next) };
  }),
  setRates: (rates, date) => set({ rates: { ...rates, USD: 1 }, date }),
  setOwn: (pair, rate) => set((s) => { const own = { ...s.own }; if (rate && rate > 0) own[pair] = rate; else delete own[pair]; return { own }; }),
  swap: () => set((s) => ({ from: s.to, to: s.from, recent: leaving(s.recent, `${s.from}>${s.to}`, `${s.to}>${s.from}`) })),
}), { name: 'atlas-currency', version: 1, storage: createJSONStorage(() => AsyncStorage), partialize: ({ from, to, amount, rates, date, own, recent }) => ({ from, to, amount, rates, date, own, recent }) }));
