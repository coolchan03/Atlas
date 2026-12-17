/**
 * Fills the home-screen widget with what is coming up: the next scheduled tasks, by time. Pure builder, plus a writer that keeps
 * the widget current as the schedule changes and as time moves on. The widget shows only what this gives it (contract.ts).
 */
import { nextOccurrence, type ScheduleTiming } from '../schedule/due';
import { useSchedule, type ScheduledTask } from '../schedule/store';
import { useWidgetContent } from './store';
import { normalizeWidget, MAX_LINES, type WidgetContent } from './contract';

const pad = (n: number) => String(n).padStart(2, '0');
const REFRESH_MS = 15 * 60 * 1000;

/** The widget content for the next tasks due after `now`. Disabled tasks are left out. */
export function nextUpContent(tasks: ScheduledTask[], now: number): WidgetContent {
  const upcoming = tasks
    .filter((t) => t.enabled)
    .map((t) => ({ t, at: nextOccurrence(t as ScheduleTiming, now) }))
    .filter((x): x is { t: ScheduledTask; at: number } => x.at !== null)
    .sort((a, b) => a.at - b.at)
    .slice(0, MAX_LINES);
  const lines = upcoming.map(({ t, at }) => {
    const d = new Date(at);
    return `${pad(d.getHours())}:${pad(d.getMinutes())}  ${t.name}`;
  });
  return normalizeWidget({ title: lines.length ? 'Next up' : 'Nothing scheduled', lines });
}

let stopWriter: (() => void) | null = null;
/**
 * Keeps the widget showing the next tasks: on every schedule change, and every 15 minutes. Returns a function that stops it.
 * Calling it again while running returns the same stop function.
 */
export function startNextUpWidget(): () => void {
  if (stopWriter) return stopWriter;
  const refresh = () => useWidgetContent.getState().setContent(nextUpContent(useSchedule.getState().tasks, Date.now()));
  refresh();
  const unsubscribe = useSchedule.subscribe((st, prev) => { if (st.tasks !== prev.tasks) refresh(); });
  const timer = setInterval(refresh, REFRESH_MS);
  (timer as { unref?: () => void }).unref?.(); // a 15-minute timer never keeps Node (tests, the Windows main process) alive
  stopWriter = () => { unsubscribe(); clearInterval(timer); stopWriter = null; };
  return stopWriter;
}
