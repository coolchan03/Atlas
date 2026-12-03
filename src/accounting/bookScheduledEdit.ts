import type { LedgerBook } from './book';
import type { BookRecurrencePeriod, BookScheduledTransaction } from './bookScheduled';

/**
 * Edits to scheduled-transaction TEMPLATE metadata: name, enabled, auto-create, reminders,
 * recurrence and occurrence limits. Identity (guid) and the template account are immutable.
 * Template split amounts are not edited here; they are not parsed yet.
 */
export interface ScheduledTemplateEdit {
  id: string;
  name?: string;
  enabled?: boolean;
  autoCreate?: boolean;
  advanceCreateDays?: number;
  advanceRemindDays?: number;
  recurrence?: Partial<{ multiplier: number; period: BookRecurrencePeriod; start: string }>;
  end?: string | null;
  occurrences?: { total: number; remaining: number } | null;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const PERIODS: readonly BookRecurrencePeriod[] = ['once', 'day', 'week', 'month', 'end of month', 'nth weekday', 'last weekday', 'year'];
const MAX_NAME = 2048;

function checkDate(value: string, label: string): string {
  if (!DATE.test(value)) throw new Error(`Invalid ${label} date.`);
  const [y, m, d] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  if (parsed.getUTCFullYear() !== y || parsed.getUTCMonth() !== m - 1 || parsed.getUTCDate() !== d) throw new Error(`Invalid ${label} date.`);
  return value;
}

function checkDays(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value < 0 || value > 3650) throw new Error(`Invalid ${label}.`);
  return value;
}

function applyRecurrence(next: BookScheduledTransaction, r: NonNullable<ScheduledTemplateEdit['recurrence']>): void {
  if (r.period !== undefined) {
    if (!PERIODS.includes(r.period)) throw new Error('Unsupported scheduled recurrence period.');
    next.recurrence.period = r.period;
  }
  if (r.multiplier !== undefined) {
    if (!Number.isSafeInteger(r.multiplier) || r.multiplier < 1 || r.multiplier > 100000) throw new Error('Recurrence multiplier must be 1 to 100000.');
    next.recurrence.multiplier = r.multiplier;
  }
  if (r.start !== undefined) next.recurrence.start = checkDate(r.start, 'recurrence start');
}

function applyEnding(next: BookScheduledTransaction, edit: ScheduledTemplateEdit): void {
  // An end date and an occurrence count are mutually exclusive, as in the GnuCash schema.
  if (edit.end && edit.occurrences) throw new Error('Choose an end date or an occurrence count, not both.');
  if (edit.end !== undefined) {
    next.end = edit.end ? checkDate(edit.end, 'end') : undefined;
    if (next.end) delete next.occurrences;
  }
  if (edit.occurrences !== undefined) {
    if (!edit.occurrences) {
      delete next.occurrences;
      return;
    }
    const { total, remaining } = edit.occurrences;
    if (!Number.isSafeInteger(total) || total < 1 || !Number.isSafeInteger(remaining) || remaining < 0 || remaining > total) {
      throw new Error('Occurrence counts must satisfy 1 <= total and 0 <= remaining <= total.');
    }
    next.occurrences = { total, remaining };
    delete next.end;
  }
}

/** Validate one edit against the template it targets and return the resulting template. */
export function applyTemplateEdit(template: BookScheduledTransaction, edit: ScheduledTemplateEdit): BookScheduledTransaction {
  if (edit.id !== template.id) throw new Error('Edit targets a different scheduled transaction.');
  const next: BookScheduledTransaction = { ...template, recurrence: { ...template.recurrence } };
  if (edit.name !== undefined) {
    const name = edit.name.trim();
    if (!name || name.length > MAX_NAME) throw new Error('Scheduled transaction name must be 1 to 2048 characters.');
    next.name = name;
  }
  if (edit.enabled !== undefined) next.enabled = edit.enabled;
  if (edit.autoCreate !== undefined) next.autoCreate = edit.autoCreate;
  if (edit.advanceCreateDays !== undefined) next.advanceCreateDays = checkDays(edit.advanceCreateDays, 'advance creation days');
  if (edit.advanceRemindDays !== undefined) next.advanceRemindDays = checkDays(edit.advanceRemindDays, 'advance reminder days');
  if (edit.recurrence) applyRecurrence(next, edit.recurrence);
  applyEnding(next, edit);
  if (next.end && next.recurrence.start && next.end < next.recurrence.start) throw new Error('End date is before the recurrence start.');
  if (next.last && next.last < next.start) throw new Error('Last occurrence is before the start date.');
  return next;
}

/**
 * Return a new book with the edited templates. Ordinary transactions, accounts and every other record are
 * returned by reference, so an unrelated change cannot alter them silently.
 */
export function previewScheduledEdits(book: LedgerBook, edits: readonly ScheduledTemplateEdit[]): LedgerBook {
  const current = book.scheduled ?? [];
  const byId = new Map(current.map(t => [t.id, t]));
  const updated = new Map<string, BookScheduledTransaction>();
  for (const edit of edits) {
    const template = byId.get(edit.id);
    if (!template) throw new Error('Unknown scheduled transaction.');
    if (updated.has(edit.id)) throw new Error('A scheduled transaction can be edited once per change.');
    updated.set(edit.id, applyTemplateEdit(updated.get(edit.id) ?? template, edit));
  }
  return { ...book, scheduled: current.map(t => updated.get(t.id) ?? t) };
}

/** The template in the shape the native writer reads (identical keys for the SQLite and XML paths). */
export interface NativeScheduledTemplate {
  id: string;
  name: string;
  enabled: boolean;
  autoCreate: boolean;
  advanceCreateDays: number;
  advanceRemindDays: number;
  start: string;
  end: string;
  numOccur: number | null;
  remOccur: number | null;
  recurrence: { multiplier: number; periodType: BookRecurrencePeriod; start: string; weekendAdjust: string };
}

export function nativeTemplate(t: BookScheduledTransaction): NativeScheduledTemplate {
  return {
    id: t.id,
    name: t.name,
    enabled: t.enabled,
    autoCreate: t.autoCreate,
    advanceCreateDays: t.advanceCreateDays,
    advanceRemindDays: t.advanceRemindDays,
    start: t.start,
    end: t.end ?? '',
    numOccur: t.occurrences?.total ?? null,
    remOccur: t.occurrences?.remaining ?? null,
    recurrence: { multiplier: t.recurrence.multiplier, periodType: t.recurrence.period, start: t.recurrence.start, weekendAdjust: t.recurrence.weekendAdjust },
  };
}

/** Pair each reviewed edit with the template it changes, so native code can check the reviewed state before writing. */
export function scheduledNativeChanges(book: LedgerBook, edits: readonly ScheduledTemplateEdit[]): { before: NativeScheduledTemplate; after: NativeScheduledTemplate }[] {
  const next = previewScheduledEdits(book, edits).scheduled ?? [];
  const byId = new Map((book.scheduled ?? []).map(t => [t.id, t]));
  return edits.map(edit => {
    const before = byId.get(edit.id);
    const after = next.find(t => t.id === edit.id);
    if (!before || !after) throw new Error('Unknown scheduled transaction.');
    return { before: nativeTemplate(before), after: nativeTemplate(after) };
  });
}
