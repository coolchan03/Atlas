import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { localUniqueId } from '../utils/uniqueId';
import type { Habit, Log } from './habits';
import { validDate } from './habits';

interface State {
  habits: Habit[];
  log: Log;
  add: (h: Omit<Habit, 'id'>) => Habit | { error: string };
  remove: (id: string) => void;
  /** Sets the value for a day (a check is 1 or 0; a number is any amount from 0 to 1,000,000). Setting nothing clears the day. */
  set: (id: string, date: string, value: number | null) => { error: string } | null;
}

/** Habits and what was logged (part of backups; stays on this phone). */
export const useHabits = create<State>()(persist((set, get) => ({
  habits: [], log: {},
  add: (h) => {
    const name = h.name.trim().slice(0, 40);
    if (!name) return { error: 'A habit needs a name.' };
    if (get().habits.length >= 30) return { error: 'You can keep up to 30 habits.' };
    if (get().habits.some((x) => x.name.toLowerCase() === name.toLowerCase())) return { error: `You already have "${name}".` };
    const habit: Habit = { ...h, name, id: localUniqueId('habit'), unit: h.unit?.trim().slice(0, 20) || undefined };
    set((s) => ({ habits: [...s.habits, habit] }));
    return habit;
  },
  remove: (id) => set((s) => { const { [id]: _gone, ...log } = s.log; return { habits: s.habits.filter((h) => h.id !== id), log }; }),
  set: (id, date, value) => {
    if (!get().habits.some((h) => h.id === id)) return { error: 'There is no such habit.' };
    if (!validDate(date)) return { error: 'The date must look like 2026-11-29 and not be in the future.' };
    if (value !== null && (!Number.isFinite(value) || value < 0 || value > 1_000_000)) return { error: 'The amount must be a number from 0 to 1,000,000.' };
    set((s) => { const days = { ...(s.log[id] ?? {}) }; if (value === null) delete days[date]; else days[date] = Math.round(value * 100) / 100; return { log: { ...s.log, [id]: days } }; });
    return null;
  },
}), { name: 'atlas-habits', storage: createJSONStorage(() => AsyncStorage), partialize: (s) => ({ habits: s.habits, log: s.log }) }));
