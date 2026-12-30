/**
 * Everything Atlas watches, in one list: web page watches, GitHub repo watches and YouTube channel watches. They are scheduled
 * tasks underneath (schedule/store.ts); this file picks them out and describes each one in plain words. Pure.
 */
import type { ScheduledTask, TaskKind } from '../schedule/store';

export const WATCH_KINDS: TaskKind[] = ['watch', 'github', 'youtube', 'earnings', 'news'];

const KIND_LABEL: Partial<Record<TaskKind, string>> = { watch: 'Web page', github: 'GitHub', youtube: 'YouTube channel', earnings: 'Earnings (SEC filings)', news: 'News' };

const HISTORY_KEPT = 12;

/** True when the person gave no words to look for, or the text holds at least one of them. */
export function mentions(text: string, onlyIf?: string): boolean {
  const words = (onlyIf ?? '').split(',').map((w) => w.trim().toLowerCase()).filter(Boolean);
  const lower = text.toLowerCase();
  return !words.length || words.some((w) => lower.includes(w));
}

/** The lines of the page that were not there at the last check, so a word already on the page does not count as news. */
export function addedText(before: string, now: string): string {
  const old = new Set(before.split('\n').map((l) => l.trim()));
  return now.split('\n').filter((l) => !old.has(l.trim())).join('\n');
}

export function withHistory(history: ScheduledTask['history'], entry: { at: number; chatId: string; answer: string }): NonNullable<ScheduledTask['history']> {
  const line = entry.answer.split('\n').map((l) => l.replace(/^[#>*\-\s]+/, '').trim()).find(Boolean) ?? 'A change';
  return [{ at: entry.at, chatId: entry.chatId, line: line.slice(0, 140) }, ...(history ?? [])].slice(0, HISTORY_KEPT);
}

/** One line for the top of the screen, such as "3 watching, 1 new, 1 with a problem". */
export function watchSummary(rows: WatcherRow[]): string {
  const on = rows.filter((r) => r.enabled).length;
  const unseen = rows.filter((r) => r.unseen).length;
  const failed = rows.filter((r) => r.error).length;
  return [`${on} watching`, unseen ? `${unseen} new` : '', failed ? `${failed} with a problem` : '', rows.length > on ? `${rows.length - on} paused` : ''].filter(Boolean).join(', ');
}

export interface WatcherRow {
  id: string;
  name: string;
  kind: string;
  /** What is watched: the page, repos or channel. */
  target: string;
  /** When it runs, in words. */
  when: string;
  lastChecked: string;
  enabled: boolean;
  error?: string;
  chatId?: string;
  /** A result the person has not opened yet. */
  unseen: boolean;
  history: NonNullable<ScheduledTask['history']>;
  onlyIf?: string;
  repeat: ScheduledTask['repeat'];
  hour: number;
}

const pad = (n: number) => String(n).padStart(2, '0');
const WEEKDAYS = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];

export function whenText(t: Pick<ScheduledTask, 'repeat' | 'hour' | 'minute' | 'weekday'>): string {
  const time = `${pad(t.hour)}:${pad(t.minute)}`;
  if (t.repeat === 'weekly' && t.weekday !== undefined) return `${WEEKDAYS[t.weekday] ?? 'Weekly'} at ${time}`;
  if (t.repeat === 'daily') return `Every day at ${time}`;
  if (t.repeat === 'weekdays') return `Weekdays at ${time}`;
  return `Once at ${time}`;
}

export function targetText(t: ScheduledTask): string {
  if (t.kind === 'watch') return t.url ?? t.prompt;
  if (t.kind === 'youtube' || t.kind === 'earnings' || t.kind === 'news') return t.url ?? t.prompt;
  return t.prompt.split('\n')[0].slice(0, 120);
}

export function watcherRows(tasks: ScheduledTask[], now = Date.now()): WatcherRow[] {
  return tasks
    .filter((t) => WATCH_KINDS.includes(t.kind))
    .map((t) => ({
      id: t.id,
      name: t.name,
      kind: KIND_LABEL[t.kind] ?? t.kind,
      target: targetText(t),
      when: whenText(t),
      lastChecked: t.lastRunAt !== undefined ? agoText(now - t.lastRunAt) : 'Not checked yet',
      enabled: t.enabled,
      error: t.lastError,
      chatId: t.lastChatId,
      unseen: !!t.lastChatId && t.resultSeen === false,
      history: t.history ?? [],
      onlyIf: t.onlyIf,
      repeat: t.repeat,
      hour: t.hour,
    }))
    .sort((a, b) => Number(b.enabled) - Number(a.enabled) || a.name.localeCompare(b.name));
}

export function agoText(ms: number): string {
  const min = Math.max(0, Math.floor(ms / 60000));
  if (min < 1) return 'Checked just now';
  if (min < 60) return `Checked ${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 48) return `Checked ${h} hour${h === 1 ? '' : 's'} ago`;
  return `Checked ${Math.round(h / 24)} days ago`;
}
