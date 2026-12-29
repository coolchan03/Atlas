/* eslint-disable max-params -- calendar helpers take the year, month, day and weekday directly. */
/**
 * Proleptic Gregorian calendar arithmetic. Pure integer math, no time zones and no Date rollover traps,
 * so dates in any year (1 to 9999) give the same answer on every device.
 */

export interface CalendarDate {
  year: number;
  /** 1 to 12. */
  month: number;
  /** 1 to 31. */
  day: number;
}

export interface CalendarCell {
  date: string;
  year: number;
  month: number;
  day: number;
  /** Sunday is 0 and Saturday is 6. */
  weekday: number;
  inMonth: boolean;
  isToday: boolean;
}

export interface MonthGrid {
  year: number;
  month: number;
  weekStart: 0 | 1;
  label: string;
  weekdays: string[];
  weeks: CalendarCell[][];
}

export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A serial day number where 1970-01-01 is 0. Works for the proleptic Gregorian calendar. */
export function dayNumber(year: number, month: number, day: number): number {
  let y = Math.trunc(year);
  const m = Math.trunc(month);
  const d = Math.trunc(day);
  y -= m <= 2 ? 1 : 0;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

/** The calendar date for a serial day number. */
export function fromDayNumber(serial: number): CalendarDate {
  const z = Math.trunc(serial) + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  let y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp + (mp < 10 ? 3 : -9);
  y += m <= 2 ? 1 : 0;
  return { year: y, month: m, day: d };
}

export function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

export function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  if (month === 4 || month === 6 || month === 9 || month === 11) return 30;
  return 31;
}

const pad = (value: number, width = 2): string => String(value).padStart(width, '0');

export function toIso(year: number, month: number, day: number): string {
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

export function parseIsoDate(value: string): CalendarDate | null {
  const match = ISO_DATE.exec(String(value ?? '').trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

export function requireIsoDate(value: string): CalendarDate {
  const parsed = parseIsoDate(value);
  if (!parsed) throw new Error(`"${String(value ?? '')}" is not a real date in YYYY-MM-DD form.`);
  return parsed;
}

export function isoFromDate(date: CalendarDate): string {
  return toIso(date.year, date.month, date.day);
}

export function localTodayIso(now: Date = new Date()): string {
  return toIso(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/** Sunday is 0 and Saturday is 6. */
export function weekdayOf(date: CalendarDate): number {
  const serial = dayNumber(date.year, date.month, date.day);
  return ((serial + 4) % 7 + 7) % 7;
}

export function weekdayIso(iso: string): number {
  return weekdayOf(requireIsoDate(iso));
}

export function weekdayName(value: number | string, short = false): string {
  const weekday = typeof value === 'string' ? weekdayIso(value) : ((Math.trunc(value) % 7) + 7) % 7;
  return short ? WEEKDAY_SHORT[weekday] : WEEKDAY_NAMES[weekday];
}

export function addDays(iso: string, days: number): string {
  const date = requireIsoDate(iso);
  if (!Number.isFinite(days)) throw new Error('days must be a number.');
  return isoFromDate(fromDayNumber(dayNumber(date.year, date.month, date.day) + Math.trunc(days)));
}

/** Signed difference: positive when end is after start. */
export function diffDays(startIso: string, endIso: string): number {
  const start = requireIsoDate(startIso);
  const end = requireIsoDate(endIso);
  return dayNumber(end.year, end.month, end.day) - dayNumber(start.year, start.month, start.day);
}

/** Nth weekday of a month (n = 1 for the first). */
export function nthWeekday(year: number, month: number, weekday: number, n: number): string {
  const firstWeekday = weekdayOf({ year, month, day: 1 });
  const offset = ((weekday - firstWeekday) % 7 + 7) % 7;
  const day = 1 + offset + (Math.trunc(n) - 1) * 7;
  if (day > daysInMonth(year, month)) throw new Error('No such weekday occurrence in this month.');
  return toIso(year, month, day);
}

/** Last given weekday of a month. */
export function lastWeekday(year: number, month: number, weekday: number): string {
  const lastDay = daysInMonth(year, month);
  const lastWeekdayNumber = weekdayOf({ year, month, day: lastDay });
  const back = ((lastWeekdayNumber - weekday) % 7 + 7) % 7;
  return toIso(year, month, lastDay - back);
}

/** ISO 8601 week: Monday starts the week; returns the ISO week-numbering year and week number. */
export function isoWeek(iso: string): { year: number; week: number } {
  const date = requireIsoDate(iso);
  const serial = dayNumber(date.year, date.month, date.day);
  const weekdayMon = (weekdayOf(date) + 6) % 7; // Monday = 0
  const thursday = fromDayNumber(serial - weekdayMon + 3);
  const jan4 = dayNumber(thursday.year, 1, 4);
  const jan4WeekdayMon = (weekdayOf({ year: thursday.year, month: 1, day: 4 }) + 6) % 7;
  const week1Monday = jan4 - jan4WeekdayMon;
  const thursdaySerial = dayNumber(thursday.year, thursday.month, thursday.day);
  return { year: thursday.year, week: Math.floor((thursdaySerial - week1Monday) / 7) + 1 };
}

/** Days since January 1 (January 1 is day 1). */
export function dayOfYear(date: CalendarDate): number {
  return dayNumber(date.year, date.month, date.day) - dayNumber(date.year, 1, 1) + 1;
}

export function monthGrid(year: number, month: number, weekStart: 0 | 1 = 0, todayIso?: string): MonthGrid {
  if (!Number.isInteger(year) || year < 1 || year > 9999) throw new Error('year must be between 1 and 9999.');
  if (!Number.isInteger(month) || month < 1 || month > 12) throw new Error('month must be between 1 and 12.');
  const firstWeekday = weekdayOf({ year, month, day: 1 });
  const leading = ((firstWeekday - weekStart) % 7 + 7) % 7;
  const startSerial = dayNumber(year, month, 1) - leading;
  const weeks: CalendarCell[][] = [];
  for (let row = 0; row < 6; row += 1) {
    const week: CalendarCell[] = [];
    for (let col = 0; col < 7; col += 1) {
      const serial = startSerial + row * 7 + col;
      const date = fromDayNumber(serial);
      const iso = isoFromDate(date);
      week.push({
        date: iso, year: date.year, month: date.month, day: date.day,
        weekday: weekdayOf(date), inMonth: date.month === month && date.year === year,
        isToday: !!todayIso && iso === todayIso,
      });
    }
    weeks.push(week);
  }
  const weekdays = Array.from({ length: 7 }, (_, i) => WEEKDAY_SHORT[(weekStart + i) % 7]);
  return { year, month, weekStart, label: `${MONTH_NAMES[month - 1]} ${year}`, weekdays, weeks };
}

/** Human line for a date: "Thursday, January 1, 2026". */
export function formatLongDate(iso: string): string {
  const date = requireIsoDate(iso);
  return `${weekdayName(weekdayOf(date))}, ${MONTH_NAMES[date.month - 1]} ${date.day}, ${date.year}`;
}
