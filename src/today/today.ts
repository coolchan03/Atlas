/**
 * What is waiting for you today, worked out from what Atlas already keeps on the phone: reminders due before midnight, review cards due,
 * and jobs that stopped and need a look. No AI and no permissions are used. The phone's calendar is not read here (that needs a
 * permission and is only done when you ask the AI to look at it).
 */
import { dueCards, type Card } from '../cards/cards';
import { latestOccurrence, nextOccurrence, type ScheduleTiming } from '../schedule/due';

export interface TodayTask extends ScheduleTiming { id: string; name: string; enabled: boolean }
export interface TodayJob { id: string; title: string; status: string; retryable?: boolean }
export interface TodayItem { id: string; icon: string; title: string; meta: string; route: string }

const pad = (n: number): string => String(n).padStart(2, '0');
const clock = (ms: number): string => `${pad(new Date(ms).getHours())}:${pad(new Date(ms).getMinutes())}`;
const endOfDay = (now: number): number => { const d = new Date(now); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime(); };
const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export function buildToday(input: { now: number; cards: Card[]; tasks: TodayTask[]; jobs: TodayJob[] }): TodayItem[] {
  const { now } = input;
  const items: TodayItem[] = [];
  const upcoming = input.tasks.filter((t) => t.enabled).map((t) => ({ t, at: nextOccurrence(t, now) })).filter((x): x is { t: TodayTask; at: number } => x.at !== null && x.at < endOfDay(now)).sort((a, b) => a.at - b.at);
  const missed = input.tasks.filter((t) => t.enabled && t.repeat === 'once' && latestOccurrence(t, now) !== null && (t.lastRunAt ?? 0) < (latestOccurrence(t, now) ?? 0) && new Date(t.onceAt ?? 0).toDateString() === new Date(now).toDateString());
  for (const t of missed) items.push({ id: `missed-${t.id}`, icon: 'bell', title: `${t.name} was due at ${clock(t.onceAt ?? now)}`, meta: 'Not done yet. Tap to open your reminders.', route: 'Schedule' });
  for (const { t, at } of upcoming.slice(0, 3)) items.push({ id: `task-${t.id}`, icon: 'clock', title: t.name, meta: `Today at ${clock(at)}`, route: 'Schedule' });
  const due = dueCards(input.cards, now, 1000).length;
  if (due > 0) items.push({ id: 'cards', icon: 'repeat', title: `${plural(due, 'review card is', 'review cards are')} due`, meta: due > 20 ? 'A session takes about 20 at a time.' : 'About two minutes.', route: 'ReviewCards' });
  const stuck = input.jobs.filter((j) => (j.status === 'failed' || j.status === 'interrupted') && j.retryable !== false);
  if (stuck.length) items.push({ id: 'jobs', icon: 'alert-circle', title: `${plural(stuck.length, 'job needs', 'jobs need')} a look`, meta: stuck[0].title, route: 'TaskCenter' });
  return items;
}
