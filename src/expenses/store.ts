import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { localUniqueId } from '../utils/uniqueId';
import { validate, type Expense } from './ledger';

interface State { expenses: Expense[]; add: (e: Partial<Omit<Expense, 'id'>>) => { id: string } | { error: string }; remove: (id: string) => void }

const MAX = 20_000;

/** The saved expenses (part of backups). Entries are checked before they are added. */
export const useExpenses = create<State>()(persist((set, get) => ({
  expenses: [],
  add: (e) => {
    const v = validate(e);
    if ('error' in v) return v;
    if (get().expenses.length >= MAX) return { error: `The list holds at most ${MAX} entries.` };
    const id = localUniqueId('exp');
    set((s) => ({ expenses: [{ ...v.entry, id }, ...s.expenses] }));
    return { id };
  },
  remove: (id) => set((s) => ({ expenses: s.expenses.filter((x) => x.id !== id) })),
}), { name: 'atlas-expenses', storage: createJSONStorage(() => AsyncStorage), partialize: (s) => ({ expenses: s.expenses }) }));
