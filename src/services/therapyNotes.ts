/**
 * Therapy chats are summarised day by day. Each day gets a heading with its date, then what happened that day in plain notes.
 * Only the counselor's chats use this; story chats keep their own notes format.
 */
import type { Message } from '../types';

export const THERAPY_NOTES_SYSTEM_PROMPT =
  'You are keeping private session notes for the person in a counselling chat. The transcript is split by "=== Day:" headings. ' +
  'Rewrite it as notes with one section per day, in the same order, each starting with its heading exactly as given. ' +
  'Under each day, write short plain lines covering only what applies: what the person talked about, how they said they felt, ' +
  'what helped, what was hard, and anything they agreed to try or come back to. ' +
  'Keep names, people, places, numbers and dates exactly as written. Do not add advice, diagnoses or judgments that the person did not say.';

const dayKey = (ts: number): string => new Date(ts).toDateString();

/** A date heading such as "=== Day: Tuesday, December 9, 2026 ===". */
export const dayHeading = (ts: number): string =>
  `=== Day: ${new Date(ts).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} ===`;

/** The transcript with a heading each time the day changes. Messages without a time are kept under the day before them. */
export function dayMarkedTranscript(messages: Message[]): string {
  const lines: string[] = [];
  let current: string | null = null;
  for (const m of messages) {
    const ts = Number.isFinite(m.timestamp) ? m.timestamp : null;
    if (ts !== null && dayKey(ts) !== current) {
      current = dayKey(ts);
      lines.push(dayHeading(ts));
    }
    lines.push(`${m.role}: ${m.content.replaceAll(/^(\w+: )/gm, '>$1')}`);
  }
  return lines.join('\n');
}

/** The weekly session check-in, used as the opening of a counselling chat. The person can change any part of it. */
export const WEEKLY_SESSION_TEMPLATE = [
  'Let us do this week\'s session. Work through these in order, one at a time, and wait for my answer before the next:',
  '1. Check-in: how I am today on a scale of 0 to 10, and how I slept.',
  '2. What has been on my mind since last week.',
  '3. Last week\'s one small thing: did I try it, and what happened.',
  '4. One main topic to look at properly today. Ask me which one.',
  '5. Reflect back what you heard, in my words, and ask whether that is right.',
  '6. One small thing to try before next week, and when I will check it.',
  '7. Close: what helped today, and what I want to bring next time.',
  'This is not a substitute for a therapist. If I mention being at risk of harm, tell me where to get help right away.',
].join('\n');

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** A weekly session is due when none has been started, or the last one was a week or more ago. */
export const weeklySessionDue = (lastStartedAt: number | null, now = Date.now()): boolean =>
  lastStartedAt === null || now - lastStartedAt >= WEEK_MS;
