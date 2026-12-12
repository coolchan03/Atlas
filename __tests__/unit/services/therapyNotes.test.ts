import { dayMarkedTranscript, weeklySessionDue, WEEKLY_SESSION_TEMPLATE } from '../../../src/services/therapyNotes';
import type { Message } from '../../../src/types';

const msg = (role: 'user' | 'assistant', content: string, timestamp: number) => ({ id: content, role, content, timestamp }) as unknown as Message;
const monday = new Date(2026, 11, 7, 9).getTime();
const tuesday = new Date(2026, 11, 8, 20).getTime();

describe('dayMarkedTranscript', () => {
  it('puts a dated heading in front of each day that has messages', () => {
    const text = dayMarkedTranscript([msg('user', 'slept badly', monday), msg('assistant', 'that sounds tiring', monday), msg('user', 'better today', tuesday)]);
    expect(text.split('\n').filter(l => l.startsWith('=== Day:'))).toEqual([
      '=== Day: Monday, December 7, 2026 ===',
      '=== Day: Tuesday, December 8, 2026 ===',
    ]);
    expect(text).toContain('user: better today');
  });
});

describe('weeklySessionDue', () => {
  const day = 24 * 60 * 60 * 1000;
  it('is due when no session has started', () => expect(weeklySessionDue(null, monday)).toBe(true));
  it('is not due within a week of the last session', () => expect(weeklySessionDue(monday, monday + 6 * day)).toBe(false));
  it('is due after a week', () => expect(weeklySessionDue(monday, monday + 7 * day)).toBe(true));
});

it('the session template asks the check-in questions in order', () => {
  expect(WEEKLY_SESSION_TEMPLATE).toContain('1. Check-in');
  expect(WEEKLY_SESSION_TEMPLATE).toContain('7. Close');
});
