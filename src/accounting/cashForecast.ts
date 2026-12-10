import {dayNumber, isoOfDay} from './cents';

export interface OpenItem { id: string; dueDate: string; amount: number }
export interface RecurringBill { id: string; dayOfMonth: number; amount: number }
export interface ForecastInput {
  asOf: string;
  openingCash: number;
  weeks: number;
  receivables: OpenItem[];
  bills: OpenItem[];
  recurring: RecurringBill[];
  /** Low case: customers pay this many days after the due date. */
  lateDays: number;
  /** Low case: costs run this far above the stated amount (0.1 = 10 percent). */
  costSpread: number;
}
export interface ForecastPoint { weekEnd: string; low: number; high: number }

const DAY_MS = 86_400_000;

/** Dates a monthly bill falls due between start and end, clamped to short months. */
function monthlyDays(bill: RecurringBill, start: number, end: number): number[] {
  const first = new Date(start * DAY_MS);
  const out: number[] = [];
  for (let k = 0; ; k++) {
    const y = first.getUTCFullYear();
    const m = first.getUTCMonth() + k;
    if (Date.UTC(y, m, 1) / DAY_MS > end) break;
    const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    const day = Date.UTC(y, m, Math.min(bill.dayOfMonth, lastDay)) / DAY_MS;
    if (day >= start && day <= end) out.push(day);
  }
  return out;
}

/**
 * Cash position at the end of each week as a low-high range.
 * High: customers pay on time, costs as stated. Low: customers pay late, costs run over.
 * Overdue open items stay in the forecast until they are paid.
 */
export function forecastRange(input: ForecastInput): ForecastPoint[] {
  const start = dayNumber(input.asOf);
  const horizonEnd = start + input.weeks * 7 - 1;
  const bills = [
    ...input.bills.map((b) => ({day: dayNumber(b.dueDate), amount: b.amount})),
    ...input.recurring.flatMap((r) => monthlyDays(r, start, horizonEnd).map((day) => ({day, amount: r.amount}))),
  ];
  const receivables = input.receivables.map((r) => ({day: dayNumber(r.dueDate), amount: r.amount}));
  const overrun = 1 + input.costSpread;

  const position = (day: number) => {
    const inHigh = receivables.filter((r) => r.day <= day).reduce((s, r) => s + r.amount, 0);
    const inLow = receivables.filter((r) => r.day + input.lateDays <= day).reduce((s, r) => s + r.amount, 0);
    const outHigh = bills.filter((b) => b.day <= day).reduce((s, b) => s + b.amount, 0);
    const outLow = bills.filter((b) => b.day <= day).reduce((s, b) => s + Math.round(b.amount * overrun), 0);
    return {high: input.openingCash + inHigh - outHigh, low: input.openingCash + inLow - outLow};
  };

  return Array.from({length: input.weeks}, (_, w) => {
    const end = start + (w + 1) * 7 - 1;
    return {weekEnd: isoOfDay(end), ...position(end)};
  });
}
