/**
 * The business register: one list of dated records for client work, meetings, decisions, recurring admin, vendors,
 * content experiments and reusable templates. One shape and one screen serve them all. Pure.
 */
import { csvEscapeCell } from '../business/socialCalendarCsv';

export type RecordKind = 'deliverable' | 'meeting' | 'decision' | 'admin' | 'goal' | 'expense' | 'vendor' | 'competitor' | 'idea' | 'risk' | 'experiment' | 'template' | 'post';
export type Every = '' | 'monthly' | 'quarterly' | 'yearly';

/** `internal` fields never appear in the copy made for a client. */
export interface RecordField { key: string; label: string; multi?: boolean; internal?: boolean }
export interface KindDef { id: RecordKind; label: string; one: string; titleLabel: string; dueLabel: string; statuses: string[]; closed: string[]; fields: RecordField[] }

export const RECORD_KINDS: KindDef[] = [
  { id: 'deliverable', label: 'Client work', one: 'deliverable', titleLabel: 'Deliverable', dueLabel: 'Due', statuses: ['Not started', 'In progress', 'In review', 'Sent'], closed: ['Sent'],
    fields: [{ key: 'client', label: 'Client' }, { key: 'reviewer', label: 'Reviewer', internal: true }, { key: 'sources', label: 'Source documents', multi: true, internal: true }, { key: 'clientNote', label: 'What the client sees', multi: true }, { key: 'internalNote', label: 'Internal notes', multi: true, internal: true }] },
  { id: 'meeting', label: 'Meetings', one: 'meeting', titleLabel: 'Meeting', dueLabel: 'Date', statuses: ['Planned', 'Held'], closed: ['Held'],
    fields: [{ key: 'client', label: 'Client' }, { key: 'agenda', label: 'Agenda and open questions', multi: true }, { key: 'notes', label: 'Notes', multi: true, internal: true }, { key: 'followUps', label: 'Follow-ups', multi: true }] },
  { id: 'decision', label: 'Decisions', one: 'decision', titleLabel: 'Decision', dueLabel: 'Revisit on', statuses: ['Open', 'Decided', 'Dropped'], closed: ['Dropped'],
    fields: [{ key: 'options', label: 'Options considered', multi: true }, { key: 'rationale', label: 'Why', multi: true }, { key: 'confidence', label: 'Confidence' }, { key: 'revisit', label: 'What would change it' }] },
  { id: 'admin', label: 'Admin', one: 'task', titleLabel: 'Task', dueLabel: 'Due', statuses: ['To do', 'Done'], closed: ['Done'],
    fields: [{ key: 'every', label: 'Repeats (monthly, quarterly or yearly)' }, { key: 'notes', label: 'Notes', multi: true }] },
  { id: 'goal', label: 'Goals', one: 'goal', titleLabel: 'Goal', dueLabel: 'By', statuses: ['On track', 'At risk', 'Met', 'Dropped'], closed: ['Met', 'Dropped'],
    fields: [{ key: 'target', label: 'Target' }, { key: 'current', label: 'Where it is now' }, { key: 'source', label: 'Where the number comes from' }] },
  { id: 'expense', label: 'Expenses', one: 'expense', titleLabel: 'What was bought', dueLabel: 'Date', statuses: ['No receipt', 'Receipt saved', 'Entered'], closed: ['Entered'],
    fields: [{ key: 'amount', label: 'Amount' }, { key: 'category', label: 'Category, for example mileage, software, supplies' }, { key: 'notes', label: 'Notes or miles driven', multi: true }] },
  { id: 'vendor', label: 'Vendors', one: 'vendor', titleLabel: 'Vendor or subscription', dueLabel: 'Renews', statuses: ['Active', 'Cancelled'], closed: ['Cancelled'],
    fields: [{ key: 'cost', label: 'Cost and billing period' }, { key: 'notes', label: 'Notes', multi: true }] },
  { id: 'competitor', label: 'Competitors', one: 'competitor', titleLabel: 'Business name', dueLabel: 'Look again on', statuses: ['Watching', 'Ignored'], closed: ['Ignored'],
    fields: [{ key: 'website', label: 'Website' }, { key: 'offer', label: 'What they offer and charge', multi: true }, { key: 'edge', label: 'Where you differ', multi: true }, { key: 'source', label: 'Where and when you saw it' }] },
  { id: 'idea', label: 'Ideas', one: 'idea', titleLabel: 'Idea', dueLabel: 'Decide by', statuses: ['New', 'Trying', 'Used', 'Parked'], closed: ['Used', 'Parked'],
    fields: [{ key: 'notes', label: 'Notes', multi: true }, { key: 'effort', label: 'Effort and cost' }] },
  { id: 'risk', label: 'Risks', one: 'risk', titleLabel: 'What could go wrong', dueLabel: 'Review on', statuses: ['Open', 'Handled'], closed: ['Handled'],
    fields: [{ key: 'likely', label: 'How likely, and how bad' }, { key: 'plan', label: 'What you will do', multi: true }] },
  { id: 'post', label: 'Content', one: 'post', titleLabel: 'Post or piece', dueLabel: 'Publish on', statuses: ['Idea', 'Drafted', 'Approved', 'Posted'], closed: ['Posted'],
    fields: [{ key: 'platform', label: 'Platform' }, { key: 'caption', label: 'Caption or text', multi: true }, { key: 'notes', label: 'Notes', multi: true, internal: true }] },
  { id: 'experiment', label: 'Experiments', one: 'experiment', titleLabel: 'What you are testing', dueLabel: 'Review on', statuses: ['Planned', 'Running', 'Finished'], closed: ['Finished'],
    fields: [{ key: 'baseline', label: 'Baseline' }, { key: 'postedAt', label: 'When it was posted' }, { key: 'format', label: 'Content format' }, { key: 'result', label: 'Result you measured' }, { key: 'source', label: 'Where the numbers came from' }] },
  { id: 'template', label: 'Templates', one: 'template', titleLabel: 'Template name', dueLabel: 'Review by', statuses: ['Draft', 'Approved'], closed: [],
    fields: [{ key: 'body', label: 'Text', multi: true }] },
];

export const kindDef = (id: RecordKind): KindDef => RECORD_KINDS.find((k) => k.id === id) ?? RECORD_KINDS[0];

export interface RecordVersion { at: number; title: string; fields: Record<string, string> }
export interface BusinessRecord {
  id: string; kind: RecordKind; title: string; status: string; due: string;
  fields: Record<string, string>; createdAt: number; updatedAt: number;
  /** Earlier text of a template, newest first. */
  versions?: RecordVersion[];
}
export type RecordDraft = { id?: string; kind: RecordKind; title: string; status: string; due: string; fields: Record<string, string> };

export const MAX_RECORDS = 2000;
const MAX_VERSIONS = 10;
const STALE_DAYS = 90;
const DAY = 86_400_000;

export const emptyDraft = (kind: RecordKind): RecordDraft => ({ kind, title: '', status: kindDef(kind).statuses[0], due: '', fields: {} });

const validDay = (text: string): boolean => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
};

/** The same day a number of months on, held to the end of a shorter month. */
export function addMonths(day: string, months: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}
const MONTHS: Record<string, number> = { monthly: 1, quarterly: 3, yearly: 12 };

const newId = () => `rec-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/** The list with a draft saved into it. Throws a sentence for the person when the draft cannot be saved. */
export function saveRecord(list: BusinessRecord[], draft: RecordDraft, now = Date.now()): BusinessRecord[] {
  const def = kindDef(draft.kind);
  const title = draft.title.trim().slice(0, 160);
  if (!title) throw new Error(`Give the ${def.one} a name.`);
  const due = draft.due.trim();
  if (due && !validDay(due)) throw new Error('Use a real date in YYYY-MM-DD form.');
  const fields = Object.fromEntries(def.fields.map((f) => [f.key, (draft.fields[f.key] ?? '').trim().slice(0, 8000)]).filter(([, v]) => v));
  const before = draft.id ? list.find((r) => r.id === draft.id) : undefined;
  if (!before && list.length >= MAX_RECORDS) throw new Error('The list is full. Delete some finished records first.');
  const status = def.statuses.includes(draft.status) ? draft.status : def.statuses[0];
  const textChanged = !!before && draft.kind === 'template' && (before.fields.body !== fields.body || before.title !== title);
  const record: BusinessRecord = {
    id: before?.id ?? newId(), kind: draft.kind, title, due, fields, createdAt: before?.createdAt ?? now, updatedAt: now,
    // Changed template text is a draft again until it is approved.
    status: textChanged && status === 'Approved' && before.status === 'Approved' ? 'Draft' : status,
    ...(textChanged ? { versions: [{ at: before.updatedAt, title: before.title, fields: before.fields }, ...(before.versions ?? [])].slice(0, MAX_VERSIONS) }
      : before?.versions ? { versions: before.versions } : {}),
  };
  return before ? list.map((r) => (r.id === record.id ? record : r)) : [record, ...list];
}

export const isOpen = (r: BusinessRecord): boolean => !kindDef(r.kind).closed.includes(r.status);

/** Marks records finished. A repeating admin task also gets its next occurrence. */
/** Closing these means dropping, cancelling or setting aside, not finishing, so no "done" button sets it. */
const NOT_FINISHABLE = new Set<RecordKind>(['decision', 'vendor', 'competitor', 'idea']);
/** The status "done" sets for this kind, or undefined where there is no such thing as done. */
export const finishedStatus = (kind: RecordKind): string | undefined => (NOT_FINISHABLE.has(kind) ? undefined : kindDef(kind).closed[0]);

export function completeRecords(list: BusinessRecord[], ids: ReadonlySet<string>, now = Date.now()): BusinessRecord[] {
  const next: BusinessRecord[] = [];
  const done = list.map((r) => {
    const last = finishedStatus(r.kind);
    if (!ids.has(r.id) || !last || !isOpen(r)) return r;
    const months = r.kind === 'admin' ? MONTHS[(r.fields.every ?? '').toLowerCase()] : 0;
    if (months && r.due) next.push({ ...r, id: `${r.id}-n${r.due}`, due: addMonths(r.due, months), createdAt: now, updatedAt: now });
    return { ...r, status: last, updatedAt: now };
  });
  return [...next.filter((n) => !done.some((r) => r.id === n.id)), ...done];
}

/** The list just before and just after one change. */
export interface RecordChange { before: BusinessRecord[]; after: BusinessRecord[] }

/** Takes back one change: what it altered or removed comes back, what it made goes, and anything added since stays. */
export function putBack(current: BusinessRecord[], change: RecordChange, now = Date.now()): BusinessRecord[] {
  const { before, after } = change;
  const made = new Map(after.map((r) => [r.id, r]));
  const had = new Set(before.map((r) => r.id));
  // Stamped now, so a merge with another device keeps the put-back version.
  const changed = new Map(before.filter((r) => made.get(r.id) !== r).map((r) => [r.id, { ...r, updatedAt: now }]));
  const kept = current.filter((r) => had.has(r.id) || !made.has(r.id)).map((r) => changed.get(r.id) ?? r);
  const here = new Set(current.map((r) => r.id));
  return [...[...changed.values()].filter((r) => !here.has(r.id)), ...kept];
}

/** Moves open records a week on: from their date, or from today when the date has passed or there is none. */
export function postponeRecords(list: BusinessRecord[], ids: ReadonlySet<string>, today: string): BusinessRecord[] {
  const now = Date.now();
  return list.map((r) => {
    if (!ids.has(r.id) || !isOpen(r)) return r;
    const from = r.due && r.due > today ? r.due : today;
    return { ...r, due: new Date(Date.parse(`${from}T00:00:00Z`) + 7 * DAY).toISOString().slice(0, 10), updatedAt: now };
  });
}

export const dueRecords = (list: BusinessRecord[], today: string, days = 7): BusinessRecord[] => {
  const until = new Date(Date.parse(`${today}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
  return list.filter((r) => isOpen(r) && r.due && r.due <= until).sort((a, b) => a.due.localeCompare(b.due));
};

/** Open and untouched for three months: worth a second look before anyone relies on it. */
export const isStale = (r: BusinessRecord, now = Date.now()): boolean => isOpen(r) && now - r.updatedAt > STALE_DAYS * DAY;

export const changedSince = (list: BusinessRecord[], since: number): BusinessRecord[] => list.filter((r) => r.updatedAt >= since).sort((a, b) => b.updatedAt - a.updatedAt);

/** The text that is safe to hand a client: nothing marked internal. */
export function clientCopy(r: BusinessRecord): string {
  const def = kindDef(r.kind);
  return [r.title, `Status: ${r.status}`, r.due ? `${def.dueLabel}: ${r.due}` : '',
    ...def.fields.filter((f) => !f.internal && r.fields[f.key]).map((f) => `${f.label}: ${r.fields[f.key]}`)].filter(Boolean).join('\n');
}

export function recordsCsv(kind: RecordKind, list: BusinessRecord[]): string {
  const def = kindDef(kind);
  const head = ['title', 'status', 'due', ...def.fields.map((f) => f.key)];
  const rows = list.filter((r) => r.kind === kind).map((r) => [r.title, r.status, r.due, ...def.fields.map((f) => r.fields[f.key] ?? '')]);
  return `${[head, ...rows].map((row) => row.map(csvEscapeCell).join(',')).join('\r\n')}\r\n`;
}

/** The records matching the words typed, in any part of them; finished ones only if asked. */
export function findRecords(list: BusinessRecord[], words: string, openOnly = false): BusinessRecord[] {
  const q = words.trim().toLowerCase();
  return list.filter((r) => (!openOnly || isOpen(r)) && (!q || [r.title, r.status, r.due, ...Object.values(r.fields)].join(' ').toLowerCase().includes(q)));
}

/** Expense amounts added up, in total and by category. Amounts that are not numbers are counted apart. */
export function expenseTotals(list: BusinessRecord[]): { total: number; byCategory: Array<[string, number]>; unreadable: number } {
  const by = new Map<string, number>();
  let total = 0;
  let unreadable = 0;
  for (const r of list.filter((x) => x.kind === 'expense')) {
    const text = (r.fields.amount ?? '').replace(/[$,\s]/g, '');
    const n = Number(text);
    if (!text || !Number.isFinite(n)) { unreadable += 1; continue; }
    const category = (r.fields.category ?? '').trim().toLowerCase() || 'uncategorised';
    by.set(category, Math.round(((by.get(category) ?? 0) + n) * 100) / 100);
    total = Math.round((total + n) * 100) / 100;
  }
  return { total, byCategory: [...by].sort((a, b) => b[1] - a[1]), unreadable };
}

export const isOverdue = (r: BusinessRecord, today: string): boolean => isOpen(r) && !!r.due && r.due < today;

export type RecordSort = 'due' | 'name' | 'changed';
export const RECORD_SORTS: Array<{ id: RecordSort; label: string }> = [{ id: 'due', label: 'By date' }, { id: 'name', label: 'By name' }, { id: 'changed', label: 'Last changed' }];
/** Open records first, then in the order asked for. */
export function sortRecords(list: BusinessRecord[], sort: RecordSort): BusinessRecord[] {
  const by: Record<RecordSort, (a: BusinessRecord, b: BusinessRecord) => number> = {
    due: (a, b) => (a.due || '9999').localeCompare(b.due || '9999'),
    name: (a, b) => a.title.localeCompare(b.title),
    changed: (a, b) => b.updatedAt - a.updatedAt,
  };
  return [...list].sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)) || by[sort](a, b));
}

export type Period = 'all' | 'month' | 'last' | 'year';
export const PERIODS: Array<{ id: Period; label: string }> = [{ id: 'all', label: 'All dates' }, { id: 'month', label: 'This month' }, { id: 'last', label: 'Last month' }, { id: 'year', label: 'This year' }];
/** The records dated in a period. Undated ones only show under All dates. */
export function inPeriod(list: BusinessRecord[], period: Period, today: string): BusinessRecord[] {
  if (period === 'all') return list;
  const prefix = period === 'year' ? today.slice(0, 4) : (period === 'month' ? today : addMonths(today, -1)).slice(0, 7);
  return list.filter((r) => r.due.startsWith(prefix));
}

/** One line per open record, for the assistant. */
export function registerSummary(list: BusinessRecord[]): string {
  return list.filter(isOpen).slice(0, 80).map((r) => `${kindDef(r.kind).label}: ${r.title} (${r.status}${r.due ? `, ${r.due}` : ''})${r.fields.client ? ` for ${r.fields.client}` : ''}`).join('\n');
}
