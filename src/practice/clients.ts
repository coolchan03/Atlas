/**
 * The person's own consulting, bookkeeping and tax practice, as plain data: clients with their stage, services, fee,
 * deadlines, intake checklist and billable time. Money is whole cents. Pure, so it is tested without the phone.
 */
export type ClientStage = 'lead' | 'proposal' | 'active' | 'past';
export type Billing = 'hourly' | 'fixed' | 'monthly';

export const CLIENT_STAGES: Array<{ id: ClientStage; label: string }> = [
  { id: 'lead', label: 'Lead' },
  { id: 'proposal', label: 'Proposal sent' },
  { id: 'active', label: 'Client' },
  { id: 'past', label: 'Past' },
];

export type Repeat = 'monthly' | 'quarterly' | 'yearly';
export const REPEATS: Array<{ id: Repeat | 'once'; label: string }> = [{ id: 'once', label: 'Once' }, { id: 'monthly', label: 'Monthly' }, { id: 'quarterly', label: 'Quarterly' }, { id: 'yearly', label: 'Yearly' }];
/** `monthDay` is the day first chosen, so a repeat on the 31st returns to it after a short month. */
export interface Deadline { id: string; label: string; due: number; done: boolean; repeat?: Repeat; monthDay?: number; updatedAt?: number }
/** An invoice made for the client, kept so it can be followed until it is paid. */
export interface Invoice { id: string; ref: string; day: number; cents: number; paid: boolean; entryIds: string[]; dueDay?: number; updatedAt?: number }
export interface TimeEntry { id: string; day: number; minutes: number; note: string; billed: boolean; invoiceId?: string }
export interface IntakeDoc { name: string; received: boolean }

export interface Client {
  id: string;
  name: string;
  contact: string;
  stage: ClientStage;
  services: string[];
  billing: Billing;
  /** Hourly rate, or the fixed or monthly fee, in cents. */
  feeCents: number;
  deadlines: Deadline[];
  hours: TimeEntry[];
  intake: IntakeDoc[];
  invoices?: Invoice[];
  /** Days a client has to pay an invoice. Unset means invoices carry no due date. */
  termsDays?: number;
  /** When the person last marked that they were in touch. */
  contactedAt?: number;
  notes: string;
  createdAt: number;
  updatedAt: number;
}

export const DAY = 24 * 60 * 60 * 1000;
/** Deadlines show as coming up this many days ahead. */
export const SOON_DAYS = 14;

/** The date an invoice made at `now` is due: that many days later on the calendar. */
const dueAfter = (now: number, days: number): number => { const d = new Date(startOfDay(now)); d.setDate(d.getDate() + days); return d.getTime(); };

const uid = (p: string) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
export const startOfDay = (at: number): number => { const d = new Date(at); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** Invoices dated in one year: the total, what has been paid of it, and what is still open. */
export function yearMoney(clients: Client[], year: number): { invoiced: number; paid: number; open: number; count: number } {
  const rows = clients.flatMap((c) => c.invoices ?? []).filter((i) => new Date(i.day).getFullYear() === year);
  const invoiced = rows.reduce((s, i) => s + i.cents, 0);
  const paid = rows.filter((i) => i.paid).reduce((s, i) => s + i.cents, 0);
  return { invoiced, paid, open: invoiced - paid, count: rows.length };
}

/** A money amount typed by the person ("85", "1,200.50") as whole cents, or null when it is not a plain amount. */
export function toCents(text: string): number | null {
  const t = text.replace(/[$,\s]/g, '');
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(t)) return null;
  const [whole, part = ''] = t.split('.');
  return Number(whole) * 100 + Number(part.padEnd(2, '0'));
}
export const money = (cents: number): string => `${cents < 0 ? '-' : ''}${Math.floor(Math.abs(cents) / 100).toLocaleString('en-US')}.${String(Math.abs(cents) % 100).padStart(2, '0')}`;

/** A date typed as YYYY-MM-DD, at local midnight, or null. */
export function parseDay(text: string): number | null {
  const m = text.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getMonth() === Number(m[2]) - 1 ? d.getTime() : null;
}
export const dayText = (at: number): string => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export function newClient(name: string, fields: Partial<Pick<Client, 'contact' | 'stage' | 'services' | 'billing' | 'feeCents'>> = {}, now = Date.now()): Client {
  const clean = name.replace(/\s+/g, ' ').trim();
  if (!clean) throw new Error('Give the client a name.');
  return { id: uid('client'), name: clean.slice(0, 80), contact: (fields.contact ?? '').slice(0, 200), stage: fields.stage ?? 'lead', services: fields.services ?? [], billing: fields.billing ?? 'hourly', feeCents: fields.feeCents ?? 0, deadlines: [], hours: [], intake: [], notes: '', createdAt: now, updatedAt: now };
}

export function addDeadline(c: Client, label: string, when: number | { due: number; repeat?: Repeat }): Client {
  const { due, repeat }: { due: number; repeat?: Repeat } = typeof when === 'number' ? { due: when } : when;
  if (!label.trim()) throw new Error('Say what is due.');
  return { ...c, deadlines: [...c.deadlines, { id: uid('due'), label: label.trim().slice(0, 120), due: startOfDay(due), done: false, ...(repeat ? { repeat, monthDay: new Date(due).getDate() } : {}) }].sort((a, b) => a.due - b.due), updatedAt: Date.now() };
}

const MONTHS: Record<Repeat, number> = { monthly: 1, quarterly: 3, yearly: 12 };

/** The same day of the month one period later, or that month's last day when it is shorter. */
export function nextDue(due: number, repeat: Repeat, monthDay = new Date(due).getDate()): number {
  const d = new Date(due);
  const month = d.getMonth() + MONTHS[repeat];
  const last = new Date(d.getFullYear(), month + 1, 0).getDate();
  return new Date(d.getFullYear(), month, Math.min(monthDay, last)).getTime();
}

/**
 * Ticks or unticks a deadline. Ticking a repeating one adds the next date, once: its id comes from this one, so ticking again,
 * or ticking it on two devices, does not add it twice.
 */
export function toggleDeadline(c: Client, id: string): Client {
  const found = c.deadlines.find((d) => d.id === id);
  if (!found) return c;
  const done = !found.done;
  const deadlines = c.deadlines.map((d) => (d.id === id ? { ...d, done, updatedAt: Date.now() } : d));
  if (done && found.repeat) {
    const [base, count = '0'] = found.id.split('~');
    const nextId = `${base}~${Number(count) + 1}`;
    if (!deadlines.some((d) => d.id === nextId)) deadlines.push({ ...found, id: nextId, done: false, due: nextDue(found.due, found.repeat, found.monthDay), updatedAt: Date.now() });
  }
  return { ...c, deadlines: deadlines.sort((a, b) => a.due - b.due), updatedAt: Date.now() };
}

export function logTime(c: Client, entry: { minutes: number; note: string; day?: number }): Client {
  const { minutes, note, day = Date.now() } = entry;
  if (!Number.isInteger(minutes) || minutes <= 0 || minutes > 24 * 60) throw new Error('Time must be between 1 minute and 24 hours.');
  return { ...c, hours: [...c.hours, { id: uid('time'), day: startOfDay(day), minutes, note: note.trim().slice(0, 200), billed: false }], updatedAt: Date.now() };
}

/** Minutes as "1 h 30 min". */
export const duration = (minutes: number): string => [Math.floor(minutes / 60) ? `${Math.floor(minutes / 60)} h` : '', minutes % 60 ? `${minutes % 60} min` : ''].filter(Boolean).join(' ') || '0 min';

export const unbilled = (c: Client): TimeEntry[] => c.hours.filter((h) => !h.billed);

/** Rate times minutes, rounded to the cent once per line. */
export const lineCents = (minutes: number, rateCents: number): number => Math.round((minutes * rateCents) / 60);

export interface InvoiceDraft { lines: Array<{ text: string; cents: number }>; totalCents: number }

/** The invoice for a client's unbilled hours (hourly), or one line for the fee (fixed or monthly). */
export function invoiceDraft(c: Client, period = ''): InvoiceDraft {
  if (c.billing !== 'hourly') {
    const text = `${c.services.join(', ') || 'Services'}${c.billing === 'monthly' ? ` for ${period || 'the month'}` : ''}`;
    return { lines: [{ text, cents: c.feeCents }], totalCents: c.feeCents };
  }
  const lines = unbilled(c).map((h) => ({ text: `${dayText(h.day)}  ${duration(h.minutes)}  ${h.note || 'Work'}`, cents: lineCents(h.minutes, c.feeCents) }));
  return { lines, totalCents: lines.reduce((s, l) => s + l.cents, 0) };
}

/** The invoice as text for a PDF: who it is from and to, each line, the total. */
export function invoiceText(c: Client, head: { from: string; ref: string; now?: number }): string {
  const { from, ref, now = Date.now() } = head;
  const draft = invoiceDraft(c);
  return [
    `# Invoice ${ref}`, '', `From: ${from || '[your business name]'}`, `To: ${c.name}`, `Date: ${dayText(now)}`,
    ...(c.termsDays === undefined ? [] : [`Due: ${dayText(dueAfter(now, c.termsDays))}`]), '',
    ...draft.lines.map((l) => `- ${l.text}: ${money(l.cents)}`), '', `**Total: ${money(draft.totalCents)}**`,
  ].join('\n');
}

/** Records an invoice that was just made and marks its time billed. A second one the same day gets its own number. */
export function recordInvoice(c: Client, made: { ref: string; cents: number; entryIds: string[]; now?: number }): Client {
  const { ref, cents, entryIds, now = Date.now() } = made;
  const invoices = c.invoices ?? [];
  const same = invoices.filter((i) => i.ref === ref || i.ref.startsWith(`${ref}-`)).length;
  const invoice: Invoice = { id: uid('invoice'), ref: same ? `${ref}-${same + 1}` : ref, day: startOfDay(now), cents, paid: false, entryIds, ...(c.termsDays === undefined ? {} : { dueDay: dueAfter(now, c.termsDays) }), updatedAt: now };
  const hours = c.hours.map((h) => (entryIds.includes(h.id) ? { ...h, billed: true, invoiceId: invoice.id } : h));
  return { ...c, hours, invoices: [invoice, ...invoices], updatedAt: now };
}

export const setPaid = (c: Client, id: string, paid: boolean): Client => ({ ...c, invoices: (c.invoices ?? []).map((i) => (i.id === id ? { ...i, paid, updatedAt: Date.now() } : i)) });

/** Removes an invoice made by mistake; its time can be invoiced again. */
export const voidInvoice = (c: Client, id: string): Client => {
  const ids = new Set(c.invoices?.find((i) => i.id === id)?.entryIds ?? []);
  return { ...c, invoices: (c.invoices ?? []).filter((i) => i.id !== id), hours: c.hours.map((h) => (ids.has(h.id) ? { ...h, billed: false, invoiceId: undefined } : h)) };
};

export const unpaid = (clients: Client[]): Array<{ client: Client; invoice: Invoice }> =>
  clients.flatMap((client) => (client.invoices ?? []).filter((i) => !i.paid).map((invoice) => ({ client, invoice }))).sort((a, b) => a.invoice.day - b.invoice.day);

/** Marks the invoiced entries (all of them when no ids are given). */
export const markBilled = (c: Client, ids?: string[]): Client => ({ ...c, hours: c.hours.map((h) => (!ids || ids.includes(h.id) ? { ...h, billed: true } : h)), updatedAt: Date.now() });

export interface DueItem { client: Client; deadline: Deadline; days: number }

/** Open deadlines across all clients up to `days` ahead, overdue ones included, soonest first. */
export function deadlinesSoon(clients: Client[], now = Date.now(), days = SOON_DAYS): DueItem[] {
  const today = startOfDay(now);
  return clients.flatMap((client) => client.deadlines.filter((d) => !d.done && d.due <= today + days * DAY).map((deadline) => ({ client, deadline, days: Math.round((deadline.due - today) / DAY) })))
    .sort((a, b) => a.deadline.due - b.deadline.due);
}

export const dueWords = (days: number): string => (days < 0 ? `${-days} day${days === -1 ? '' : 's'} overdue` : days === 0 ? 'due today' : `due in ${days} day${days === 1 ? '' : 's'}`);

export interface PracticeAlarm { id: string; at: number; title: string; body: string }

/** A reminder at 9 in the morning three days before each open deadline and on the day. */
export function practiceAlarms(clients: Client[], now: number): PracticeAlarm[] {
  const out: PracticeAlarm[] = [];
  for (const c of clients) for (const d of c.deadlines.filter((x) => !x.done)) {
    for (const before of [3, 0]) {
      const at = d.due - before * DAY + 9 * 60 * 60 * 1000;
      if (at > now) out.push({ id: `practice:${d.id}:${before}`, at, title: `${c.name}: ${d.label}`, body: before ? `Due in ${before} days. Tap to open Atlantis.` : 'Due today. Tap to open Atlantis.' });
    }
  }
  return out.sort((a, b) => a.at - b.at).slice(0, 40);
}

/** How many clients sit at each stage, for the pipeline line. */
export function pipeline(clients: Client[]): Record<ClientStage, number> {
  const out: Record<ClientStage, number> = { lead: 0, proposal: 0, active: 0, past: 0 };
  for (const c of clients) out[c.stage] += 1;
  return out;
}
