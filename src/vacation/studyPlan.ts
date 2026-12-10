/**
 * Study targets for a trip: how many days are left, and how many minutes of study the person's daily time adds up to by the trip date,
 * per week and per month. Dates are calendar days (YYYY-MM-DD) and are compared without time zones. A trip today or in the past has no
 * plan. Pure.
 */

export interface StudyPlan {
  /** Whole days from today to the trip date. */
  days: number;
  /** Weeks to the trip, rounded up: the last week may be short. */
  weeks: number;
  /** Minutes of study from today to the trip, at the daily time. */
  totalMinutes: number;
  minutesPerWeek: number;
  minutesPerMonth: number;
}

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

/** Days since the epoch for a calendar date, or null when the text is not a real date. */
function dayNumber(iso: string): number | null {
  const m = ISO_DAY.exec(iso);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const ms = Date.UTC(y, mo - 1, d);
  const back = new Date(ms);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
  return Math.round(ms / DAY_MS);
}

export function tripStudyPlan(todayIso: string, tripIso: string, minutesPerDay: number): StudyPlan | null {
  const today = dayNumber(todayIso);
  const trip = dayNumber(tripIso);
  if (today === null || trip === null) return null;
  if (!Number.isFinite(minutesPerDay) || minutesPerDay <= 0) return null;
  const days = trip - today;
  if (days < 1) return null;
  return {
    days,
    weeks: Math.ceil(days / 7),
    totalMinutes: days * minutesPerDay,
    minutesPerWeek: minutesPerDay * 7,
    minutesPerMonth: minutesPerDay * 30,
  };
}
