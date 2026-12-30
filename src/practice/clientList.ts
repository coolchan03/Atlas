/** Finding, ordering, adding in bulk and saving the client list, and reaching a client. Pure. */
import { csvEscapeCell } from '../business/socialCalendarCsv';
import { parseClipboardTable } from '../utils/tableFormat';
import { CLIENT_STAGES, dayText, money, type Client, type ClientStage } from './clients';
import { isOpen, kindDef, type BusinessRecord } from './register';

export type ClientSort = 'added' | 'name' | 'due';
export interface ClientView { query: string; stage: ClientStage | 'all'; sort: ClientSort }
export const SHOW_ALL: ClientView = { query: '', stage: 'all', sort: 'added' };
export const SORTS: Array<{ id: ClientSort; label: string }> = [{ id: 'added', label: 'Recently added' }, { id: 'name', label: 'Name' }, { id: 'due', label: 'Next date' }];

const nextDate = (c: Client): number => Math.min(Infinity, ...c.deadlines.filter((d) => !d.done).map((d) => d.due));

export function filterClients(clients: Client[], view: ClientView): Client[] {
  const words = view.query.toLowerCase().split(/\s+/).filter(Boolean);
  const kept = clients.filter((c) => {
    const text = [c.name, c.contact, c.notes, ...c.services].join(' ').toLowerCase();
    return (view.stage === 'all' || c.stage === view.stage) && words.every((w) => text.includes(w));
  });
  if (view.sort === 'name') return kept.sort((a, b) => a.name.localeCompare(b.name));
  if (view.sort === 'due') return kept.sort((a, b) => nextDate(a) - nextDate(b) || a.name.localeCompare(b.name));
  return kept;
}

export interface NewClientRow { name: string; contact: string; services: string[] }

/**
 * A pasted list: one client per line, as name, email or phone, then services (separated by ; ). Cells may be split by
 * tabs (copied from a spreadsheet) or commas. A first line that says "name" is a heading. Names already listed are skipped.
 */
export function parseClientList(text: string, existing: string[]): { add: NewClientRow[]; skipped: number } {
  const rows = parseClipboardTable(text).map((r) => r.map((cell) => cell.trim())).filter((r) => r[0]);
  if (rows.length && /^(client )?name$/i.test(rows[0][0])) rows.shift();
  const seen = new Set(existing.map((n) => n.trim().toLowerCase()));
  const add: NewClientRow[] = [];
  let skipped = 0;
  for (const [name, contact = '', ...rest] of rows) {
    const key = name.replace(/\s+/g, ' ').toLowerCase();
    if (seen.has(key)) { skipped += 1; continue; }
    seen.add(key);
    add.push({ name, contact, services: rest.join(';').split(';').map((s) => s.trim()).filter(Boolean).slice(0, 12) });
  }
  return { add, skipped };
}

export function clientsCsv(clients: Client[]): string {
  const head = ['name', 'contact', 'stage', 'services', 'billing', 'fee', 'next date', 'notes'];
  const rows = clients.map((c) => [c.name, c.contact, CLIENT_STAGES.find((s) => s.id === c.stage)?.label ?? c.stage, c.services.join('; '),
    c.billing, c.feeCents ? money(c.feeCents) : '', Number.isFinite(nextDate(c)) ? dayText(nextDate(c)) : '', c.notes]);
  return `${[head, ...rows].map((row) => row.map(csvEscapeCell).join(',')).join('\r\n')}\r\n`;
}

/** An update safe to send the client: their open work and dates. Internal notes, reviewers and sources are left out. */
export function statusUpdate(client: Client, records: BusinessRecord[], today: string): string {
  const theirs = records.filter((r) => isOpen(r) && (r.kind === 'deliverable' || r.kind === 'meeting') && (r.fields.client ?? '').trim().toLowerCase() === client.name.toLowerCase());
  const work = theirs.map((r) => {
    const note = r.kind === 'deliverable' ? r.fields.clientNote : r.fields.followUps;
    return `- ${r.title} (${r.status.toLowerCase()}${r.due ? `, ${kindDef(r.kind).dueLabel.toLowerCase()} ${r.due}` : ''})${note ? `: ${note}` : ''}`;
  });
  const dates = client.deadlines.filter((d) => !d.done).sort((a, b) => a.due - b.due).map((d) => `- ${d.label}: ${dayText(d.due)}`);
  if (!work.length && !dates.length) return '';
  return [`Hi ${client.name},`, `Here is where things stand on ${today}.`,
    work.length ? `Work in progress:\n${work.join('\n')}` : '', dates.length ? `Dates coming up:\n${dates.join('\n')}` : ''].filter(Boolean).join('\n\n');
}

/** The email address and phone number written in a contact box, when there are any. */
export function contactParts(contact: string): { email?: string; phone?: string } {
  const email = contact.match(/[^\s@,;<>()]+@[^\s@,;<>()]+\.[^\s@,;<>()]+/)?.[0];
  const rest = email ? contact.replace(email, ' ') : contact;
  // A web address is full of digits and is not a phone number.
  const phone = /https?:\/\//i.test(rest) ? undefined : rest.match(/\+?\d[\d\s().-]{5,}\d/)?.[0];
  return { email, phone: phone && phone.replace(/\D/g, '').length >= 7 ? phone.trim() : undefined };
}

/** A link that opens the person's own mail app with the message ready. Nothing is sent by Atlantis. */
export const mailLink = (email: string, subject: string, body: string): string =>
  `mailto:${encodeURIComponent(email).replace(/%40/g, '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
export const phoneLink = (phone: string): string => `tel:${phone.replace(/[^\d+]/g, '')}`;
