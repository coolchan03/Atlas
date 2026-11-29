import { bestStreak, isDone, streak, summaryLines, week, type Habit, type Log } from '../../src/habits/habits';

const water: Habit = { id: 'w', name: 'Water', kind: 'number', unit: 'glasses', goal: 8 };
const walk: Habit = { id: 'k', name: 'Walk', kind: 'check' };
const screen: Habit = { id: 's', name: 'Screen time', kind: 'number', unit: 'hours', goal: 3, atMost: true };

describe('habits', () => {
  it('decides what counts as done (a goal is a floor, or a ceiling for screen time)', () => {
    expect(isDone(water, 8)).toBe(true); expect(isDone(water, 7)).toBe(false); expect(isDone(water, undefined)).toBe(false);
    expect(isDone(screen, 2)).toBe(true); expect(isDone(screen, 4)).toBe(false);
    expect(isDone(walk, 1)).toBe(true); expect(isDone(walk, 0)).toBe(false);
    expect(isDone({ id: 'm', name: 'Mood', kind: 'number' }, 3)).toBe(true);
  });
  it('counts streaks back from today, or from yesterday while today is still empty, and across a month end', () => {
    const log: Log = { k: { '2026-03-29': 1, '2026-03-30': 1, '2026-03-31': 1, '2026-04-01': 1 } };
    expect(streak(walk, log, '2026-04-01')).toBe(4);
    expect(streak(walk, log, '2026-04-02')).toBe(4); // today not logged yet: the streak is still alive
    expect(streak(walk, log, '2026-04-03')).toBe(0); // a whole day missed
    expect(bestStreak(walk, { k: { ...log.k, '2026-03-20': 1, '2026-03-21': 1 } })).toBe(4);
  });
  it('summarizes the week: days done, average, and whether it is up or down on the week before', () => {
    const log: Log = { w: { '2026-04-01': 8, '2026-03-31': 9, '2026-03-30': 7, '2026-03-26': 4, '2026-03-25': 4 } };
    const w = week(water, log, '2026-04-01');
    expect(w.days).toHaveLength(7); expect(w.days[6]).toMatchObject({ date: '2026-04-01', value: 8, done: true });
    expect(w.doneDays).toBe(2); expect(w.average).toBe(7); expect(w.previousAverage).toBe(4); expect(w.trend).toBe('up');
    expect(week(walk, {}, '2026-04-01').trend).toBeNull();
    expect(summaryLines([water], log, '2026-04-01')[0]).toBe('Water: 2 of 7 days done, average 7 glasses (higher than the week before), streak 3 days.');
  });
});
