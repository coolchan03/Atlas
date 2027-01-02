/** Vacation pauses: date ranges in which scheduled learning does not run. Pure, so it is tested without a device. */
import { isRealCalendarDay } from '../utils/realCalendarDay';

export interface VacationPause { start: number; end: number }

/** "2026-12-20" .. "2026-12-27" (both days included, local time) -> a pause from the first moment to the last. */
export function pauseFromDates(from: string, to: string): VacationPause {
  const parse = (s: string, endOfDay: boolean) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) throw new Error(`Use YYYY-MM-DD, got: ${s}`);
    if (!isRealCalendarDay(s)) throw new Error(`${s} is not a real date; use YYYY-MM-DD.`);
    return endOfDay
      ? new Date(+m[1], +m[2] - 1, +m[3] + 1, 0, 0, 0, 0).getTime() - 1
      : new Date(+m[1], +m[2] - 1, +m[3], 0, 0, 0, 0).getTime();
  };
  const pause = { start: parse(from, false), end: parse(to, true) };
  if (pause.end < pause.start) throw new Error('The vacation ends before it starts.');
  return pause;
}

/** True when `moment` falls inside any pause. */
export const isPaused = (moment: number, pauses: VacationPause[]): boolean =>
  pauses.some((p) => moment >= p.start && moment <= p.end);
