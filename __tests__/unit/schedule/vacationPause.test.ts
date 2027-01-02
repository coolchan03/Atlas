import { isDue, type ScheduleTiming } from '../../../src/schedule/due';
import { pauseFromDates } from '../../../src/schedule/vacation';

const at = (y: number, m: number, d: number, h: number, min = 0) => new Date(y, m, d, h, min).getTime();
const daily: ScheduleTiming & { enabled: boolean } = { enabled: true, repeat: 'daily', hour: 8, minute: 0, createdAt: at(2026, 11, 1, 0) };

it('does not run a task whose occurrence falls inside a vacation pause', () => {
  const trip = [pauseFromDates('2026-12-20', '2026-12-27')];
  expect(isDue(daily, at(2026, 11, 22, 8, 1), trip)).toBe(false);
  expect(isDue(daily, at(2026, 11, 22, 8, 1))).toBe(true);
});

it('runs again on the first day after the pause', () => {
  const trip = [pauseFromDates('2026-12-20', '2026-12-27')];
  expect(isDue(daily, at(2026, 11, 28, 8, 1), trip)).toBe(true);
});

it('refuses impossible vacation dates instead of rolling them to another day', () => {
  expect(() => pauseFromDates('2026-02-30', '2026-03-02')).toThrow(/not a real date/);
  expect(() => pauseFromDates('2026-12-20', '2026-04-31')).toThrow(/not a real date/);
});
