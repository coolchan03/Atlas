import { clientsSummary, feedSummary, jobsSummary, watchersSummary } from '../../../src/screens/HomeScreen/liveWidgetData';
import { OPEN_TARGETS, openTarget } from '../../../src/screens/HomeScreen/openTargets';
import { newJob, setStage } from '../../../src/jobs/jobs';
import { addDeadline, newClient, DAY } from '../../../src/practice/clients';
import { ROUNDTABLE_FORMATS } from '../../../src/roundtable/formats';
import * as fs from 'fs';
import * as path from 'path';

const NOW = new Date(2027, 0, 10, 12).getTime();

it('shows the newest feed, or how to start one', () => {
  expect(feedSummary([]).lines[0]).toContain('No feed yet');
  const feeds = [
    { id: 'old', topic: 'Old', createdAt: 1, posts: [{ channel: 'a', title: 'x' }] },
    { id: 'new', topic: 'Space news', createdAt: 2, posts: [1, 2, 3, 4, 5, 6].map((n) => ({ channel: 'r/space', title: `Post ${n}` })) },
  ] as never;
  const s = feedSummary(feeds);
  expect(s.title).toBe('Space news');
  expect(s.lines).toEqual(['r/space: Post 1', 'r/space: Post 2', 'r/space: Post 3', 'r/space: Post 4']);
});

it('lists interviews and follow-ups for open applications', () => {
  expect(jobsSummary([], NOW).lines[0]).toContain('No open applications');
  const applied = setStage(newJob({ posting: 'Staff Accountant at Lakeside\nGAAP' }), 'applied', NOW - 8 * DAY);
  const interview = { ...newJob({ posting: 'Analyst at Acme' }), stage: 'interview' as const, interviewAt: NOW + 2 * DAY };
  const s = jobsSummary([applied, interview], NOW);
  expect(s.title).toBe('2 open applications');
  expect(s.lines[0]).toMatch(/^Interview: Acme/);
  expect(s.lines[1]).toMatch(/^Follow up: Staff Accountant/);
});

it('lists client deadlines soon, or a count when nothing is due', () => {
  expect(clientsSummary([], NOW).lines[0]).toContain('No clients yet');
  const a = { ...addDeadline(newClient('Diner'), 'Sales tax', NOW + 3 * DAY), stage: 'active' as const };
  expect(clientsSummary([a], NOW)).toEqual({ title: '1 deadline in the next two weeks', lines: ['Diner: Sales tax, due in 3 days'] });
  expect(clientsSummary([newClient('Lead')], NOW)).toEqual({ title: 'Nothing due in the next two weeks', lines: ['0 active clients, 1 other'] });
});

it('puts watchers with a problem first', () => {
  expect(watchersSummary([], NOW).lines[0]).toContain('Nothing watched yet');
  const base = { repeat: 'daily', hour: 8, minute: 0, prompt: '', enabled: true };
  const tasks = [
    { ...base, id: '1', name: 'Repo', kind: 'github', lastRunAt: NOW - 3600000 },
    { ...base, id: '2', name: 'Prices page', kind: 'watch', url: 'https://example.com', lastError: 'timeout' },
    { ...base, id: '3', name: 'Chat task', kind: 'chat' },
  ] as never;
  const s = watchersSummary(tasks, NOW);
  expect(s.title).toBe('2 watchers on, 1 with a problem');
  expect(s.lines[0]).toBe('Prices page: last check failed');
});

it('opens only screens that exist and rooms that exist', () => {
  const nav = fs.readFileSync(path.join(__dirname, '../../../src/navigation/AppNavigator.tsx'), 'utf8') + fs.readFileSync(path.join(__dirname, '../../../src/extraScreens.ts'), 'utf8');
  for (const t of OPEN_TARGETS) expect(nav).toMatch(new RegExp(`(name="${t.route}"|name: '${t.route}')`));
  for (const t of OPEN_TARGETS.filter((x) => x.params?.formatId)) expect(ROUNDTABLE_FORMATS.some((f) => f.id === t.params!.formatId)).toBe(true);
  expect(new Set(OPEN_TARGETS.map((t) => t.id)).size).toBe(OPEN_TARGETS.length);
  expect(openTarget('missing')).toBeUndefined();
});
