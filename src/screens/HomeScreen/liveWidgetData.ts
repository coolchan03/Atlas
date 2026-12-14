/**
 * What the live home widgets show: the newest offline feed, job follow-ups and interviews, client deadlines, and watchers.
 * Pure, so each is tested without a device. Each returns a title and a few short lines.
 */
import { feedWidgetContent } from '../../widgets/feedWidget';
import type { OfflineFeed } from '../../offlineFeed/feedTypes';
import { followUpsDue, isOpen, type Job } from '../../jobs/jobs';
import { deadlinesSoon, dueWords, type Client } from '../../practice/clients';
import { watcherRows } from '../../watchers/watchers';
import type { ScheduledTask } from '../../schedule/store';

export interface LiveSummary { title: string; lines: string[] }
const LINES = 4;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function feedSummary(feeds: OfflineFeed[]): LiveSummary {
  const c = feedWidgetContent(feeds);
  return { title: c.title, lines: c.lines.slice(0, LINES) };
}

export function jobsSummary(jobs: Job[], now = Date.now()): LiveSummary {
  const open = jobs.filter(isOpen);
  if (!open.length) return { title: 'Job applications', lines: ['No open applications. Tap to add a posting.'] };
  const interviews = open.filter((j) => j.interviewAt !== undefined && j.interviewAt >= now).sort((a, b) => (a.interviewAt ?? 0) - (b.interviewAt ?? 0));
  const lines = [
    ...interviews.map((j) => `Interview: ${j.company}, ${new Date(j.interviewAt ?? 0).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}`),
    ...followUpsDue(open, now).map((j) => `Follow up: ${j.title} at ${j.company}`),
  ];
  return { title: plural(open.length, 'open application'), lines: (lines.length ? lines : ['Nothing to follow up today.']).slice(0, LINES) };
}

export function clientsSummary(clients: Client[], now = Date.now()): LiveSummary {
  const due = deadlinesSoon(clients, now);
  if (!clients.length) return { title: 'My practice', lines: ['No clients yet. Tap to add one.'] };
  const active = clients.filter((c) => c.stage === 'active').length;
  return {
    title: due.length ? `${plural(due.length, 'deadline')} in the next two weeks` : 'Nothing due in the next two weeks',
    lines: due.length ? due.slice(0, LINES).map((d) => `${d.client.name}: ${d.deadline.label}, ${dueWords(d.days)}`) : [`${plural(active, 'active client')}, ${plural(clients.length - active, 'other')}`],
  };
}

export function watchersSummary(tasks: ScheduledTask[], now = Date.now()): LiveSummary {
  const rows = watcherRows(tasks, now);
  if (!rows.length) return { title: 'Watchers', lines: ['Nothing watched yet. Tap to watch a page, repo or channel.'] };
  const on = rows.filter((r) => r.enabled);
  const problems = on.filter((r) => r.error);
  return {
    title: `${plural(on.length, 'watcher')} on${problems.length ? `, ${problems.length} with a problem` : ''}`,
    lines: [...problems, ...on.filter((r) => !r.error)].slice(0, LINES).map((r) => `${r.name}: ${r.error ? 'last check failed' : r.lastChecked}`),
  };
}
