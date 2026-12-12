/**
 * What the counselor remembers across weeks: the core issues from the therapy chats (boundaries, self-esteem and so on),
 * one belief-strength rating per week for each, and the prompt that ties them into a weekly session.
 * Pure: the store and the model are passed in, so this is easy to test.
 */
import { WEEKLY_SESSION_TEMPLATE } from '../therapyNotes';

export interface WeeklyRating { weekStart: number; score: number }
export interface CoreIssue { id: string; theme: string; note: string; ratings: WeeklyRating[]; updatedAt: number }

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const key = (theme: string) => theme.trim().toLowerCase().replaceAll(/\s+/g, '-').slice(0, 60);

/** Methods with research behind them (CBT, ACT, motivational interviewing, behavioural activation). Offered as options, never as a diagnosis. */
export const THERAPY_METHODS: string[] = [
  'Socratic questioning: ask what the evidence for and against a belief is, one question at a time, and let the person reach the answer.',
  'Thought record: situation, automatic thought, belief strength 0 to 10, then alternative thought and new strength.',
  'Graded challenge: test one unhelpful belief at a time with a small behavioural experiment, and review the result together.',
  'Behavioural activation: pick one small valued activity for the week and rate mood before and after it.',
  'Values check (ACT): name what matters in this area, and one action this week that moves toward it.',
  'Reflective listening (motivational interviewing): reflect feelings and ambivalence before offering any suggestion.',
  'Paced breathing or grounding for a hard moment: slow exhale for about a minute, then name three things in the room.',
];

export const CRISIS_LINE = 'If you are thinking about hurting yourself or someone else, stop this chat and contact local emergency services or a crisis line now.';

/** Adds an issue, or updates its note when the theme is already known. */
export function upsertIssue(issues: CoreIssue[], input: { theme: string; note: string }, now = Date.now()): CoreIssue[] {
  const { theme, note } = input;
  const id = key(theme);
  if (!id) return issues;
  const existing = issues.find(i => i.id === id);
  if (!existing) return [...issues, { id, theme: theme.trim().slice(0, 60), note: note.trim().slice(0, 400), ratings: [], updatedAt: now }];
  return issues.map(i => (i.id === id ? { ...i, note: note.trim().slice(0, 400) || i.note, updatedAt: now } : i));
}

/** Records this week's belief-strength rating (0 to 10). One rating per issue per week; a later one that week replaces the earlier. */
export function recordWeek(issues: CoreIssue[], input: { id: string; score: number }, now = Date.now()): CoreIssue[] {
  const weekStart = now - (now % WEEK_MS);
  const clamped = Math.max(0, Math.min(10, Math.round(input.score)));
  return issues.map(i => {
    if (i.id !== input.id) return i;
    const ratings = [...i.ratings.filter(r => r.weekStart !== weekStart), { weekStart, score: clamped }].sort((a, b) => a.weekStart - b.weekStart);
    return { ...i, ratings, updatedAt: now };
  });
}

/** One line of progress for an issue: the scores in order and the direction over the weeks recorded. */
export function progressLine(issue: CoreIssue): string {
  if (issue.ratings.length === 0) return `${issue.theme}: no weekly rating yet`;
  const scores = issue.ratings.map(r => r.score);
  if (scores.length === 1) return `${issue.theme}: ${scores[0]} (first rating)`;
  const change = scores[scores.length - 1] - scores[0];
  const direction = change < 0 ? 'lower' : change > 0 ? 'higher' : 'the same';
  return `${issue.theme}: ${scores.join(' → ')} (${direction} than the first week)`;
}

/** The weekly session prompt: the template, what is known about each issue, the methods, and the crisis line. */
export function buildWeeklyPrompt(issues: CoreIssue[], summaries: string[]): string {
  const known = issues.length
    ? issues.map(i => `- ${progressLine(i)}${i.note ? `. Notes: ${i.note}` : ''}`).join('\n')
    : '- Nothing recorded yet. Ask what the main issues are before going further.';
  const recent = summaries.filter(Boolean).slice(-3).join('\n---\n');
  return [
    WEEKLY_SESSION_TEMPLATE,
    '',
    'Core issues from earlier sessions, with belief-strength ratings (0 means not at all true, 10 means completely true):',
    known,
    recent ? `Recent session notes:\n${recent}` : '',
    `Methods you may use, one at a time, and only after asking: ${THERAPY_METHODS.join(' ')}`,
    'Challenge an unhelpful belief gently and slowly. Never argue the person out of a feeling, and never give a diagnosis.',
    CRISIS_LINE,
  ].filter(Boolean).join('\n');
}


/** True when a weekly session is due: none has started yet, or the last one started a week or more ago. */
export function weeklySessionDue(lastStartedAt: number | null, now: number): boolean {
  return lastStartedAt === null || now - lastStartedAt >= WEEK_MS;
}
