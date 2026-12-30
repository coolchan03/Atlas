/**
 * The day-to-day of looking after clients: who has not heard from you, how old unpaid invoices are, where the month's
 * hours went, and the spreadsheets a bookkeeper asks for. Plain sums on the client records, so it is tested without a phone.
 */
import { tableToCsv } from '../utils/tableFormat';
import { DAY, dayText, duration, lineCents, money, startOfDay, unbilled, type Client, type Invoice } from './clients';

/** An active client with no noted contact for this long is listed as quiet. */
export const QUIET_DAYS = 30;

const daysSince = (at: number, now: number): number => Math.round((startOfDay(now) - startOfDay(at)) / DAY);

export const markContacted = (c: Client, now = Date.now()): Client => ({ ...c, contactedAt: now, updatedAt: now });

export function lastContact(c: Client, now = Date.now()): string {
  if (!c.contactedAt) return 'No contact noted yet';
  const days = daysSince(c.contactedAt, now);
  return days <= 0 ? 'Contacted today' : `Last contact ${days} day${days === 1 ? '' : 's'} ago`;
}

/** Active clients not contacted for QUIET_DAYS, longest first. A client never marked counts from the day they were added. */
export const quietClients = (clients: Client[], now = Date.now()): Array<{ client: Client; days: number }> =>
  clients.filter((c) => c.stage === 'active').map((client) => ({ client, days: daysSince(client.contactedAt ?? client.createdAt, now) }))
    .filter((x) => x.days >= QUIET_DAYS).sort((a, b) => b.days - a.days);

/** A line of notes with today's date in front, above the older ones. Refused when full, so no older line is cut off. */
export function addDatedNote(c: Client, text: string, now = Date.now()): Client {
  const line = text.trim();
  if (!line) return c;
  const notes = [`${dayText(now)}: ${line}`, c.notes].filter(Boolean).join('\n');
  if (notes.length > 4000) throw new Error('The notes are full. Shorten them, then add this line.');
  return { ...c, notes, updatedAt: now };
}

/** How an unpaid invoice stands: days past its due date when it has one, otherwise days since it was made. */
export function invoiceAge(i: Invoice, now = Date.now()): string {
  if (i.dueDay === undefined) {
    const days = daysSince(i.day, now);
    return days <= 0 ? 'made today' : `${days} day${days === 1 ? '' : 's'} old`;
  }
  const late = daysSince(i.dueDay, now);
  return late > 0 ? `${late} day${late === 1 ? '' : 's'} overdue` : `due ${dayText(i.dueDay)}`;
}

/** Unpaid money by how long ago the invoice was made. */
export function aging(clients: Client[], now = Date.now()): { upTo30: number; upTo60: number; over60: number } {
  const out = { upTo30: 0, upTo60: 0, over60: 0 };
  for (const i of clients.flatMap((c) => c.invoices ?? []).filter((x) => !x.paid)) {
    const days = daysSince(i.day, now);
    out[days <= 30 ? 'upTo30' : days <= 60 ? 'upTo60' : 'over60'] += i.cents;
  }
  return out;
}

/** The clients invoiced the most in one year. */
export const topClients = (clients: Client[], year: number, count = 3): Array<{ name: string; cents: number }> =>
  clients.map((c) => ({ name: c.name, cents: (c.invoices ?? []).filter((i) => new Date(i.day).getFullYear() === year).reduce((s, i) => s + i.cents, 0) }))
    .filter((x) => x.cents > 0).sort((a, b) => b.cents - a.cents).slice(0, count);

/** Minutes logged this calendar month, per client, most first. */
export function monthTime(clients: Client[], now = Date.now()): Array<{ client: Client; minutes: number }> {
  const month = dayText(now).slice(0, 7);
  return clients.map((client) => ({ client, minutes: client.hours.filter((h) => dayText(h.day).startsWith(month)).reduce((s, h) => s + h.minutes, 0) }))
    .filter((x) => x.minutes > 0).sort((a, b) => b.minutes - a.minutes);
}

/** "Owes 200.00. 1 h 30 min to invoice." for a client's row in the list, or nothing. */
export function clientMoneyLine(c: Client): string {
  const owed = (c.invoices ?? []).filter((i) => !i.paid).reduce((s, i) => s + i.cents, 0);
  const minutes = c.billing === 'hourly' ? unbilled(c).reduce((s, h) => s + h.minutes, 0) : 0;
  return [owed ? `Owes ${money(owed)}.` : '', minutes ? `${duration(minutes)} to invoice.` : ''].filter(Boolean).join(' ');
}

const plain = (cents: number): string => money(cents).replace(/,/g, '');

/** Every time entry, newest first, with its value at the client's hourly rate. */
export function timesheetCsv(clients: Client[]): { text: string; count: number } {
  const rows = clients.flatMap((c) => c.hours.map((h) => ({ c, h }))).sort((a, b) => b.h.day - a.h.day);
  const lines = rows.map(({ c, h }) => [dayText(h.day), c.name, String(h.minutes), h.note, h.billed ? 'yes' : 'no', c.billing === 'hourly' ? plain(lineCents(h.minutes, c.feeCents)) : '']);
  return { text: tableToCsv([['Date', 'Client', 'Minutes', 'Work', 'Invoiced', 'Value'], ...lines]), count: rows.length };
}

/** Every invoice, newest first. */
export function invoicesCsv(clients: Client[]): { text: string; count: number } {
  const rows = clients.flatMap((c) => (c.invoices ?? []).map((i) => ({ c, i }))).sort((a, b) => b.i.day - a.i.day);
  const lines = rows.map(({ c, i }) => [i.ref, c.name, dayText(i.day), i.dueDay === undefined ? '' : dayText(i.dueDay), plain(i.cents), i.paid ? 'yes' : 'no']);
  return { text: tableToCsv([['Invoice', 'Client', 'Date', 'Due', 'Amount', 'Paid'], ...lines]), count: rows.length };
}

/**
 * A one-time deadline moved a week on from today, or from its own date when that is later. Repeating ones are not moved:
 * the next date is counted from this one, so moving it could skip a month.
 */
export const postponeDeadline = (c: Client, id: string, now = Date.now()): Client => ({
  ...c,
  deadlines: c.deadlines.map((d) => (d.id === id ? { ...d, due: startOfDay(Math.max(d.due, startOfDay(now)) + 7 * DAY + DAY / 2), updatedAt: now } : d)).sort((a, b) => a.due - b.due),
  updatedAt: now,
});
