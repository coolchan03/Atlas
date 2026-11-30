/** The AI's tools for the habit log: write down a day's value for a habit, and read the week's summary. */
import type { ToolSpec } from '../aitools/types';
import { dateKey, summaryLines } from './habits';
import { useHabits } from './store';

const find = (name: unknown) => { const n = String(name ?? '').trim().toLowerCase(); return useHabits.getState().habits.find((h) => h.name.toLowerCase() === n) ?? useHabits.getState().habits.find((h) => h.name.toLowerCase().includes(n) && n.length > 2); };

export const HABIT_TOOLS: ToolSpec[] = [
  { name: 'habit_log', description: 'Write down a habit for a day: done (a yes or no habit) or an amount (a number habit such as water or sleep). The habit must already exist; today by default.', tags: ['habit', 'log', 'track', 'water', 'sleep', 'steps', 'mood', 'streak', 'health log', 'did I', 'tracker'],
    input: { habit: { type: 'string', description: 'The habit name', required: true }, value: { type: 'number', description: 'The amount, or 1 for done and 0 for not done (default 1)' }, date: { type: 'string', description: 'YYYY-MM-DD (today by default)' } }, output: 'What was written down.', permissions: ['compute'],
    run: (a) => {
      const h = find(a.habit);
      if (!h) throw new Error(`There is no habit called "${String(a.habit)}". The habits are: ${useHabits.getState().habits.map((x) => x.name).join(', ') || 'none yet'}.`);
      const date = a.date ?? dateKey(Date.now());
      const value = a.value === undefined ? 1 : Number(a.value);
      const err = useHabits.getState().set(h.id, date, value);
      if (err) throw new Error(err.error);
      return { habit: h.name, date, value };
    } },
  { name: 'habit_summary', description: 'How the habits went over the last seven days: days done, averages, whether a number is higher or lower than the week before, and streaks. Counted from what was logged.', tags: ['habit summary', 'weekly summary', 'how am I doing', 'streak', 'trend', 'health summary'],
    input: {}, output: 'One line per habit.', permissions: ['compute'],
    run: () => ({ lines: summaryLines(useHabits.getState().habits, useHabits.getState().log, dateKey(Date.now())), note: 'This is what was logged, not medical advice.' }) },
];
