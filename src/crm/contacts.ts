import { localDay } from '../utils/localDay';
/**
 * Personal CRM, first draft: the people the person wants to keep in touch with, what was last said, and what to do next.
 * Pure rules live here; the store keeps them on the device. Nothing is sent anywhere.
 */
export interface Contact {
  id: string;
  name: string;
  /** Who they are to the person, in a few words: "client", "cousin", "landlord". */
  role: string;
  notes: string[];
  lastContact?: number;
  nextStep: string;
  /** When the next step is due (a time stamp), or undefined for no date. */
  nextDate?: number;
  /** Check in again after this many days with no contact. 0 means never. */
  everyDays: number;
  createdAt: number;
}

export const DAY = 86_400_000;
const MAX_NOTES = 40;
const NOTE_CHARS = 400;

const clean = (s: unknown, max: number): string => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export function newContact(name: string, fields: Partial<Pick<Contact, 'role' | 'nextStep' | 'nextDate' | 'everyDays'>> = {}, now = Date.now()): Contact {
  const n = clean(name, 80);
  if (!n) throw new Error('A person needs a name.');
  return {
    id: `c_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: n, role: clean(fields.role, 60), notes: [], nextStep: clean(fields.nextStep, 200),
    nextDate: fields.nextDate, everyDays: Math.max(0, Math.min(365, Math.round(fields.everyDays ?? 0))), createdAt: now,
  };
}

/** Adds a note and counts it as contact today. The oldest notes drop first once there are too many. */
export function logContact(c: Contact, note: string, now = Date.now()): Contact {
  const text = clean(note, NOTE_CHARS);
  return { ...c, lastContact: now, notes: text ? [...c.notes, `${localDay(now)}: ${text}`].slice(-MAX_NOTES) : c.notes };
}

/** Why this person is due, or null when they are not. A dated step that has come up beats the check-in rule. */
export function dueReason(c: Contact, now = Date.now()): string | null {
  if (c.nextStep && c.nextDate !== undefined && c.nextDate <= now) return `${c.nextStep} (was due ${new Date(c.nextDate).toISOString().slice(0, 10)})`;
  if (c.everyDays > 0) {
    const since = c.lastContact ?? c.createdAt;
    const days = Math.floor((now - since) / DAY);
    if (days >= c.everyDays) return c.lastContact ? `No contact for ${days} days` : `Added ${days} days ago and not contacted yet`;
  }
  return null;
}

/** People who are due, the longest overdue first. */
export function dueContacts(all: Contact[], now = Date.now()): Array<{ contact: Contact; reason: string }> {
  return all
    .map((contact) => ({ contact, reason: dueReason(contact, now) }))
    .filter((x): x is { contact: Contact; reason: string } => x.reason !== null)
    .sort((a, b) => (a.contact.lastContact ?? a.contact.createdAt) - (b.contact.lastContact ?? b.contact.createdAt));
}

/** Finds a person by name: exact first, then the one name that contains what was typed. Several matches return null so the caller can ask. */
export function findContact(all: Contact[], name: string): Contact | null {
  const q = clean(name, 80).toLowerCase();
  if (!q) return null;
  const exact = all.find((c) => c.name.toLowerCase() === q);
  if (exact) return exact;
  const part = all.filter((c) => c.name.toLowerCase().includes(q));
  return part.length === 1 ? part[0] : null;
}

/** A day typed as YYYY-MM-DD. Empty text means no date (undefined); text that is not a real day gives null so the screen can say so. */
export function parseDay(text: string): number | undefined | null {
  const t = text.trim();
  if (!t) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return null;
  const ms = Date.parse(`${t}T00:00:00Z`);
  return Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== t ? null : ms;
}
