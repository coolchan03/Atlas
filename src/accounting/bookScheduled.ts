/**
 * Native GnuCash scheduled transactions (`gnc:schedxaction`), read-only.
 * Templates are never posted as ordinary transactions; the decoder only validates shape.
 */
const GUID = /^[a-f0-9]{32}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const PERIODS = ['once', 'day', 'week', 'month', 'end of month', 'nth weekday', 'last weekday', 'year'] as const;
const WEEKEND = ['none', 'back', 'forward'] as const;
const MAX_SCHEDULED = 2000;

export type BookRecurrencePeriod = (typeof PERIODS)[number];
export type BookWeekendAdjust = (typeof WEEKEND)[number];

export interface BookScheduledTransaction {
  id: string;
  name: string;
  enabled: boolean;
  autoCreate: boolean;
  advanceCreateDays: number;
  advanceRemindDays: number;
  instanceCount: number;
  start: string;
  last?: string;
  end?: string;
  occurrences?: { total: number; remaining: number };
  templateAccountId: string;
  recurrence: { multiplier: number; period: BookRecurrencePeriod; start: string; weekendAdjust: BookWeekendAdjust };
}

function obj(v: unknown): Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('Invalid scheduled transaction record.');
  return v as Record<string, unknown>;
}
function str(r: Record<string, unknown>, k: string, max = 512): string {
  const v = r[k];
  if (typeof v !== 'string' || v.length > max) throw new Error('Invalid scheduled transaction field.');
  return v;
}
function date(r: Record<string, unknown>, k: string, optional = false): string | undefined {
  const v = str(r, k, 10);
  if (!v) {
    if (optional) return undefined;
    throw new Error('Scheduled transaction is missing a date.');
  }
  if (!DATE.test(v)) throw new Error('Invalid scheduled transaction date.');
  return v;
}
function int(r: Record<string, unknown>, k: string, [min, max]: readonly [number, number]): number {
  const v = r[k];
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < min || v > max) throw new Error('Invalid scheduled transaction number.');
  return v;
}

/** Validate every scheduled template in a decoded book. Unknown structure fails closed. */
export function decodeScheduled(raw: unknown): BookScheduledTransaction[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > MAX_SCHEDULED) throw new Error('Unsupported scheduled transaction list.');
  return raw.map(item => {
    const r = obj(item);
    const id = str(r, 'id', 32).toLowerCase();
    const templateAccountId = str(r, 'templateAccountId', 32).toLowerCase();
    if (!GUID.test(id) || !GUID.test(templateAccountId)) throw new Error('Invalid GnuCash identifier.');
    const rec = obj(r.recurrence);
    const period = str(rec, 'periodType', 32);
    if (!(PERIODS as readonly string[]).includes(period)) throw new Error('Unsupported scheduled recurrence period.');
    const weekend = str(rec, 'weekendAdjust', 16);
    if (!(WEEKEND as readonly string[]).includes(weekend)) throw new Error('Unsupported weekend adjustment.');
    const numOccur = r.numOccur;
    const remOccur = r.remOccur;
    const hasOccurrences = typeof numOccur === 'number' && typeof remOccur === 'number';
    const end = date(r, 'end', true);
    if (end && hasOccurrences) throw new Error('Scheduled transaction has both an end date and an occurrence count.');
    const sx: BookScheduledTransaction = {
      id,
      name: str(r, 'name', 512),
      enabled: r.enabled === true,
      autoCreate: r.autoCreate === true,
      advanceCreateDays: int(r, 'advanceCreateDays', [0, 3650]),
      advanceRemindDays: int(r, 'advanceRemindDays', [0, 3650]),
      instanceCount: int(r, 'instanceCount', [0, Number.MAX_SAFE_INTEGER]),
      start: date(r, 'start') as string,
      last: date(r, 'last', true),
      end,
      templateAccountId,
      recurrence: {
        multiplier: int(rec, 'multiplier', [1, 100000]),
        period: period as BookRecurrencePeriod,
        start: date(rec, 'start') as string,
        weekendAdjust: weekend as BookWeekendAdjust,
      },
    };
    if (hasOccurrences) sx.occurrences = { total: numOccur as number, remaining: remOccur as number };
    return sx;
  });
}
