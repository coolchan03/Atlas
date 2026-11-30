import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { localUniqueId } from '../utils/uniqueId';
import { CATEGORIES, validate, type Expense } from './ledger';
import { billsDue, dayKey, toExpense, type Bill } from './finance';

interface State {
  expenses: Expense[];
  /** A monthly limit per category (0 or missing: no limit). */
  budgets: Record<string, number>;
  bills: Bill[];
  /** "billId:YYYY-MM" for every bill already added to the list, so deleting an entry does not bring it back. */
  appliedBills: string[];
  add: (e: Partial<Omit<Expense, 'id'>>) => { id: string } | { error: string };
  remove: (id: string) => void;
  setBudget: (category: string, amount: number | null) => { error: string } | null;
  addBill: (b: Omit<Bill, 'id'>) => { error: string } | null;
  removeBill: (id: string) => void;
  /** Adds the bills that have come due since they were last added; returns how many. */
  applyBills: (now?: number) => number;
}

const MAX = 20_000;

/** The saved expenses (part of backups). Entries are checked before they are added. */
export const useExpenses = create<State>()(persist((set, get) => ({
  expenses: [], budgets: {}, bills: [], appliedBills: [],
  add: (e) => {
    const v = validate(e);
    if ('error' in v) return v;
    if (get().expenses.length >= MAX) return { error: `The list holds at most ${MAX} entries.` };
    const id = localUniqueId('exp');
    set((s) => ({ expenses: [{ ...v.entry, id }, ...s.expenses] }));
    return { id };
  },
  remove: (id) => set((s) => ({ expenses: s.expenses.filter((x) => x.id !== id) })),
  setBudget: (category, amount) => {
    if (!(CATEGORIES as readonly string[]).includes(category)) return { error: 'Unknown category.' };
    if (amount !== null && (!Number.isFinite(amount) || amount < 0 || amount > 1e7)) return { error: 'The budget must be a number from 0 up.' };
    set((s) => { const budgets = { ...s.budgets }; if (!amount) delete budgets[category]; else budgets[category] = Math.round(amount * 100) / 100; return { budgets }; });
    return null;
  },
  addBill: (b) => {
    const name = b.name.trim().slice(0, 60);
    if (!name) return { error: 'Say what the bill is.' };
    if (!Number.isFinite(b.amount) || b.amount <= 0 || b.amount > 1e7) return { error: 'The amount must be a number above zero.' };
    if (!Number.isInteger(b.day) || b.day < 1 || b.day > 28) return { error: 'The day must be from 1 to 28.' };
    if (get().bills.length >= 40) return { error: 'You can keep up to 40 bills.' };
    set((s) => ({ bills: [...s.bills, { id: localUniqueId('bill'), name, amount: Math.round(b.amount * 100) / 100, day: b.day, startsOn: dayKey(Date.now()), category: (CATEGORIES as readonly string[]).includes(b.category) ? b.category : 'Bills' }] }));
    return null;
  },
  removeBill: (id) => set((s) => ({ bills: s.bills.filter((b) => b.id !== id) })),
  applyBills: (now = Date.now()) => {
    const due = billsDue(get().bills, get().appliedBills, now);
    // Only a bill that really went onto the list is marked as added, so one that could not be saved (the list is full) is tried again later.
    const added = due.filter((x) => 'id' in get().add(toExpense(x)));
    if (added.length) set((s) => ({ appliedBills: [...s.appliedBills, ...added.map((x) => `${x.bill.id}:${x.month}`)].slice(-600) }));
    return added.length;
  },
}), { name: 'atlas-expenses', storage: createJSONStorage(() => AsyncStorage), partialize: (s) => ({ expenses: s.expenses, budgets: s.budgets, bills: s.bills, appliedBills: s.appliedBills }) }));
