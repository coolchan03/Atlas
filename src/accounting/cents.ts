/** Money is integer cents. Plain decimal text in, integer out; no floats. */
export function toCents(text: string): number {
  const m = /^([+-]?)(\d{1,12})(?:\.(\d{1,2}))?$/.exec(text.trim().replace(/[$,\s]/g, ''));
  if (!m) throw new Error('Enter an amount with at most two decimals.');
  const cents = Number(m[2]) * 100 + Number((m[3] ?? '').padEnd(2, '0'));
  return m[1] === '-' ? -cents : cents;
}

const DAY_MS = 86_400_000;

/** Whole days since the epoch for a YYYY-MM-DD date (UTC, so no timezone drift). */
export function dayNumber(iso: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) throw new Error('Dates must be YYYY-MM-DD.');
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DAY_MS;
}

export function isoOfDay(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}
