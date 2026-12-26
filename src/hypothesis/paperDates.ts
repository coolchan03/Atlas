/** Strict YYYY-MM-DD date keys for the paper-test ledger. Pure. */

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isDateKey(value: string): boolean {
  const m = DATE_KEY.exec(value);
  if (!m) return false;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(ms);
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

/** Milliseconds for a valid date key; 0 for a malformed one. */
export function dateKeyToMs(value: string): number {
  if (!isDateKey(value)) return 0;
  const [y, m, d] = value.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

/** Moves a date key by whole days, keeping YYYY-MM-DD. */
export function addDaysKey(value: string, days: number): string {
  const next = new Date(dateKeyToMs(value) + days * 86_400_000);
  return next.toISOString().slice(0, 10);
}
