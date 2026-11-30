/** Calendar arithmetic in UTC, so a daylight-saving change can never move a date. Dates go in and out as YYYY-MM-DD. */

const DAY = 86_400_000;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function parseDate(text: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text).trim());
  const d = m ? new Date(0) : null;
  if (m && d) d.setUTCFullYear(+m[1], +m[2] - 1, +m[3]); // not Date.UTC, which reads the years 0 to 99 as 1900 to 1999
  if (!d || d.getUTCFullYear() !== +m![1] || d.getUTCMonth() !== +m![2] - 1 || d.getUTCDate() !== +m![3]) throw new Error(`"${text}" is not a date written as YYYY-MM-DD.`);
  return d;
}
export const formatDate = (d: Date): string => d.toISOString().slice(0, 10);
export const weekday = (d: Date): string => WEEKDAYS[d.getUTCDay()];

export const addDays = (d: Date, n: number): Date => new Date(d.getTime() + n * DAY);
export const daysBetween = (a: Date, b: Date): number => Math.round((b.getTime() - a.getTime()) / DAY);

/** Adds months, keeping the day of the month where it exists and using the last day where it does not (31 January plus a month is 28 or 29 February). */
export function addMonths(d: Date, months: number): Date {
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), Math.min(d.getUTCDate(), last)));
}

const isBusinessDay = (d: Date, holidays: Set<string>): boolean => d.getUTCDay() !== 0 && d.getUTCDay() !== 6 && !holidays.has(formatDate(d));

/** Moves forward (or back, for a negative count) by whole business days: weekends and the listed holidays are skipped. */
export function addBusinessDays(args: { from: Date; days: number; holidays?: string[] }): Date {
  const holidays = new Set(args.holidays ?? []);
  const step = args.days < 0 ? -1 : 1;
  let d = args.from;
  for (let left = Math.abs(args.days); left > 0;) { d = addDays(d, step); if (isBusinessDay(d, holidays)) left--; }
  return d;
}

/** How many business days lie after `a` up to and including `b`. */
export function businessDaysBetween(args: { a: Date; b: Date; holidays?: string[] }): number {
  const holidays = new Set(args.holidays ?? []);
  const sign = args.b >= args.a ? 1 : -1;
  let [count, d] = [0, args.a];
  while (formatDate(d) !== formatDate(args.b)) { d = addDays(d, sign); if (isBusinessDay(d, holidays)) count += sign; }
  return count;
}
