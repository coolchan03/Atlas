/**
 * Lets the AI make a scheduled task from what you say ("remind me every morning at 7 to read me the news"). The model fills in
 * the fields; this checks them and saves the task, and returns the sentence the model tells you. Pure apart from the store.
 */
import { describeTiming, nextTimeOfDay, parseClock, type Repeat } from './due';
import { useSchedule } from './store';
import { normalizeBrowseUrl } from '../services/browser/browserService';

const REPEATS: Repeat[] = ['once', 'daily', 'weekdays', 'weekly'];
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

export { parseClock } from './due';

/** The optional page a task reads first: checked as a web address, or an error to tell the model. */
function pageFrom(raw: unknown): { url?: string; error?: string } {
  if (!String(raw ?? '').trim()) return {};
  try { return { url: normalizeBrowseUrl(String(raw)) }; } catch (e) { return { error: `That page address cannot be used: ${(e as Error).message}` }; }
}

/** What the saved reply says about a page the task reads first (nothing, when it reads none). */
function readsNote(url: string | undefined): string {
  return url ? ` It reads ${url} first, text only, and does not press anything there.` : '';
}

export function createScheduledTask(args: Record<string, unknown>, now = Date.now()): string {
  const clock = parseClock(String(args.time ?? ''));
  if (!clock) return 'The time was not clear. Ask the user for a time like 07:30.';
  const repeat = String(args.repeat ?? 'daily').toLowerCase() as Repeat;
  if (!REPEATS.includes(repeat)) return 'The repeat must be once, daily, weekdays or weekly.';
  const weekday = DAYS.indexOf(String(args.weekday ?? '').toLowerCase());
  if (repeat === 'weekly' && weekday < 0) return 'For a weekly task, say which day of the week.';
  const isBriefing = String(args.kind ?? '').toLowerCase() === 'briefing';
  const prompt = String(args.task ?? '').trim();
  if (!isBriefing && !prompt) return 'Say what the task should do.';
  const page = pageFrom(args.url);
  if (page.error) return page.error;
  const url = page.url;
  const name = String(args.name ?? '').trim().slice(0, 60) || (isBriefing ? 'Daily briefing' : prompt.slice(0, 40));
  const timing = { repeat, hour: clock.hour, minute: clock.minute, ...(repeat === 'weekly' ? { weekday } : {}), ...(repeat === 'once' ? { onceAt: nextTimeOfDay(clock.hour, clock.minute, now) } : {}) };
  useSchedule.getState().add({ name, kind: isBriefing ? 'briefing' : 'prompt', prompt: isBriefing ? '' : prompt, url, ...timing });
  // Only the saving is reported here. Whether a notification will really appear is checked separately (see notificationNote).
  return `Saved the schedule "${name}": ${describeTiming({ ...timing, createdAt: now }).toLowerCase()}.${readsNote(url)} It can be seen or changed in Settings > Scheduled tasks.`;
}
