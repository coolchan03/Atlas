/**
 * Habits and body or mood numbers, kept as plain data: a habit is either a yes or no for the day, or a number (glasses of water, hours of
 * sleep, steps) with an optional daily goal. Streaks, weekly summaries and trends are counted by code from what was logged, so they are
 * exactly what was entered. Nothing here is medical advice, and a missed day is just a day with nothing logged.
 */
export interface Habit { id: string; name: string; kind: 'check' | 'number'; unit?: string; /** A daily goal for a number habit. */ goal?: number; /** The goal is a ceiling (screen time), not a floor. */ atMost?: boolean }
export type Log = Record<string, Record<string, number>>;

export const PRESETS: Array<Omit<Habit, 'id'>> = [
  { name: 'Water', kind: 'number', unit: 'glasses', goal: 8 },
  { name: 'Sleep', kind: 'number', unit: 'hours', goal: 7 },
  { name: 'Steps', kind: 'number', unit: 'steps', goal: 8000 },
  { name: 'Walk', kind: 'check' },
  { name: 'Took my medication', kind: 'check' },
  { name: 'Mood (1 to 5)', kind: 'number', unit: 'out of 5' },
  { name: 'Screen time', kind: 'number', unit: 'hours', goal: 3, atMost: true },
];

const DAY = 864e5;
export const dateKey = (ms: number): string => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const shift = (key: string, days: number): string => { const [y, m, d] = key.split('-').map(Number); return dateKey(new Date(y, m - 1, d + days, 12).getTime()); };

/** Whether a value counts as done for the habit: a check needs 1; a number needs its goal (above it, or below it for a ceiling), or any entry when it has no goal. */
export function isDone(h: Habit, value: number | undefined): boolean {
  if (value === undefined) return false;
  if (h.kind === 'check') return value >= 1;
  if (h.goal === undefined) return true;
  return h.atMost ? value <= h.goal : value >= h.goal;
}

/** The current streak: days in a row that were done, counting back from today (or from yesterday when today is not done yet, so the morning does not show a broken streak). */
export function streak(h: Habit, log: Log, today: string): number {
  const days = log[h.id] ?? {};
  let day = isDone(h, days[today]) ? today : shift(today, -1);
  let n = 0;
  while (isDone(h, days[day]) && n < 3650) { n++; day = shift(day, -1); }
  return n;
}

export function bestStreak(h: Habit, log: Log): number {
  const days = log[h.id] ?? {};
  const done = Object.keys(days).filter((d) => isDone(h, days[d])).sort();
  let [best, run, prev] = [0, 0, ''];
  for (const d of done) { run = prev && shift(prev, 1) === d ? run + 1 : 1; best = Math.max(best, run); prev = d; }
  return best;
}

export interface Week { days: Array<{ date: string; value?: number; done: boolean }>; doneDays: number; logged: number; average: number | null; previousAverage: number | null; trend: 'up' | 'down' | 'flat' | null }

/** The last seven days (today last), how many were done, the average of the days with a number, and whether that is above or below the seven days before. */
export function week(h: Habit, log: Log, today: string): Week {
  const days = log[h.id] ?? {};
  const rows = Array.from({ length: 7 }, (_v, i) => { const date = shift(today, i - 6); return { date, value: days[date], done: isDone(h, days[date]) }; });
  const avg = (from: number, to: number): number | null => { const v = Array.from({ length: to - from }, (_x, i) => days[shift(today, from + i)]).filter((x): x is number => x !== undefined); return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null; };
  const [average, previousAverage] = [avg(-6, 1), avg(-13, -6)];
  const trend = h.kind === 'number' && average !== null && previousAverage !== null ? (Math.abs(average - previousAverage) <= Math.max(0.05 * previousAverage, 0.1) ? 'flat' : average > previousAverage ? 'up' : 'down') : null;
  return { days: rows, doneDays: rows.filter((r) => r.done).length, logged: rows.filter((r) => r.value !== undefined).length, average, previousAverage, trend };
}

/** One plain sentence per habit for the AI or a share sheet. */
export function summaryLines(habits: Habit[], log: Log, today: string): string[] {
  return habits.map((h) => {
    const w = week(h, log, today);
    const s = streak(h, log, today);
    const avg = h.kind === 'number' && w.average !== null ? `, average ${w.average}${h.unit ? ` ${h.unit}` : ''}${w.trend && w.trend !== 'flat' ? ` (${w.trend === 'up' ? 'higher' : 'lower'} than the week before)` : ''}` : '';
    return `${h.name}: ${w.doneDays} of 7 days done${avg}, streak ${s} day${s === 1 ? '' : 's'}.`;
  });
}

export const validDate = (key: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(key) && !Number.isNaN(Date.parse(key)) && Date.parse(key) <= Date.now() + DAY;
