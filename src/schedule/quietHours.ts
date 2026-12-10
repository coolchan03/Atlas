/**
 * Quiet hours: a daily window (for example 22:00 to 07:00) in which scheduled tasks do not run. A task that comes due
 * inside the window waits and runs once the window ends. The window may cross midnight.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface QuietHours { enabled: boolean; startMinute: number; endMinute: number }

export const DEFAULT_QUIET_HOURS: QuietHours = { enabled: false, startMinute: 22 * 60, endMinute: 7 * 60 };

interface QuietState { quiet: QuietHours; setQuiet: (q: Partial<QuietHours>) => void }

export const useQuietHours = create<QuietState>()(persist((set, get) => ({
  quiet: DEFAULT_QUIET_HOURS,
  setQuiet: (q) => set({ quiet: { ...get().quiet, ...q } }),
}), { name: 'atlas-quiet-hours', storage: createJSONStorage(() => AsyncStorage) }));

/** Is this moment inside the quiet window? `minuteOfDay` is local time, 0 to 1439. Equal start and end means no window. */
export function inQuietHours(q: QuietHours, minuteOfDay: number): boolean {
  if (!q.enabled || q.startMinute === q.endMinute) return false;
  return q.startMinute < q.endMinute
    ? minuteOfDay >= q.startMinute && minuteOfDay < q.endMinute
    : minuteOfDay >= q.startMinute || minuteOfDay < q.endMinute;
}

export function quietNow(now: number = Date.now()): boolean {
  const d = new Date(now);
  return inQuietHours(useQuietHours.getState().quiet, d.getHours() * 60 + d.getMinutes());
}

/**
 * When a notification due at `at` may show. Outside the window that is `at` itself; inside it, the moment the window ends.
 * Local clock arithmetic, so a DST change can move the hold by an hour.
 */
export function heldUntilAfterQuiet(q: QuietHours, at: number): number {
  const d = new Date(at);
  if (!inQuietHours(q, d.getHours() * 60 + d.getMinutes())) return at;
  const minutesLeft = (q.endMinute - (d.getHours() * 60 + d.getMinutes()) + 1440) % 1440;
  const intoMinute = d.getSeconds() * 1000 + d.getMilliseconds();
  return at - intoMinute + minutesLeft * 60_000;
}
