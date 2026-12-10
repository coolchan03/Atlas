/**
 * Quiet hours: a daily window (local time) in which background notices and sounds are held back. The window may cross midnight
 * (22:00 to 07:00). Pure: the caller passes the wall-clock minute of day, so it is tested without a device.
 */

export interface QuietHours {
  enabled: boolean;
  /** Start minute of day, 0 to 1439 (22:00 is 1320). */
  startMinute: number;
  /** End minute of day, exclusive, 0 to 1439 (07:00 is 420). */
  endMinute: number;
}

export const DEFAULT_QUIET_HOURS: QuietHours = { enabled: false, startMinute: 22 * 60, endMinute: 7 * 60 };

const DAY = 24 * 60;

const wrap = (m: number): number => ((Math.trunc(m) % DAY) + DAY) % DAY;

/** Whether `minuteOfDay` falls inside the quiet window. An empty window (start equals end) is never quiet. */
export function isQuietAt(quiet: QuietHours, minuteOfDay: number): boolean {
  if (!quiet.enabled) return false;
  const start = wrap(quiet.startMinute);
  const end = wrap(quiet.endMinute);
  const now = wrap(minuteOfDay);
  if (start === end) return false;
  return start < end ? now >= start && now < end : now >= start || now < end;
}

/** Minutes until the quiet window ends, or 0 when it is not quiet now. */
export function minutesUntilQuietEnds(quiet: QuietHours, minuteOfDay: number): number {
  if (!isQuietAt(quiet, minuteOfDay)) return 0;
  return (wrap(quiet.endMinute) - wrap(minuteOfDay) + DAY) % DAY;
}

/** Validates a window from settings input: both minutes must be whole numbers of minutes in the day. */
export function isValidQuietWindow(quiet: QuietHours): boolean {
  const ok = (m: number) => Number.isInteger(m) && m >= 0 && m < DAY;
  return ok(quiet.startMinute) && ok(quiet.endMinute);
}
