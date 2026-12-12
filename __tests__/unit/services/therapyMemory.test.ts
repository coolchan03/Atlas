import { upsertIssue, recordWeek, progressLine, buildWeeklyPrompt, CRISIS_LINE, THERAPY_METHODS } from '../../../src/services/therapy/therapyMemory';

const WEEK = 7 * 24 * 60 * 60 * 1000;
const t0 = Date.UTC(2026, 0, 5);

it('keeps one issue per theme and updates its note', () => {
  let issues = upsertIssue([], { theme: 'Boundaries', note: 'says yes to everything' });
  issues = upsertIssue(issues, { theme: ' boundaries ', note: 'now saying no sometimes' });
  expect(issues).toHaveLength(1);
  expect(issues[0].note).toBe('now saying no sometimes');
});

it('records one rating per week and shows the direction of change', () => {
  let issues = upsertIssue([], { theme: 'Self-esteem', note: '' });
  issues = recordWeek(issues, { id: 'self-esteem', score: 8 }, t0);
  issues = recordWeek(issues, { id: 'self-esteem', score: 6 }, t0 + WEEK);
  issues = recordWeek(issues, { id: 'self-esteem', score: 5 }, t0 + 2 * WEEK);
  expect(progressLine(issues[0])).toBe('Self-esteem: 8 → 6 → 5 (lower than the first week)');
});

it('replaces a second rating in the same week', () => {
  let issues = upsertIssue([], { theme: 'Sleep', note: '' });
  issues = recordWeek(issues, { id: 'sleep', score: 4 }, t0);
  issues = recordWeek(issues, { id: 'sleep', score: 3 }, t0 + 1000);
  expect(issues[0].ratings).toHaveLength(1);
  expect(issues[0].ratings[0].score).toBe(3);
});

it('the weekly prompt carries the issues, the methods and the crisis line', () => {
  const issues = recordWeek(upsertIssue([], { theme: 'Boundaries', note: 'hard to say no' }), { id: 'boundaries', score: 7 }, t0);
  const prompt = buildWeeklyPrompt(issues, ['Monday: talked about work']);
  expect(prompt).toContain('Boundaries: 7 (first rating)');
  expect(prompt).toContain('Socratic questioning');
  expect(prompt).toContain('Monday: talked about work');
  expect(prompt).toContain(CRISIS_LINE);
  expect(THERAPY_METHODS.length).toBeGreaterThan(3);
});

it('says so when nothing is recorded yet', () => {
  expect(buildWeeklyPrompt([], [])).toContain('Nothing recorded yet');
});
