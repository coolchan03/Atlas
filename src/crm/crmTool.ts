/** The chat tool for the personal CRM: add a person, log a conversation, set the next step, list who is due. Everything stays on the device. */
import type { ToolDefinition } from '../services/tools/types';
import { dueContacts, findContact, newContact, type Contact } from './contacts';
import { MAX_CONTACTS, useContacts } from './contactStore';
import { localDay } from '../utils/localDay';

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const day = (ms?: number): string => (ms ? localDay(ms) : 'never');

const when = (v: unknown, label = 'next_date'): number | undefined => {
  const text = str(v);
  if (!text) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new Error(`${label} must be a real date in YYYY-MM-DD form`);
  const ms = Date.parse(`${text}T00:00:00Z`);
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== text) throw new Error(`${label} must be a real date in YYYY-MM-DD form`);
  return ms;
};
const daysArg = (v: unknown): number | undefined => {
  if (v === undefined || v === null || String(v).trim() === '') return undefined;
  const days = Number(v);
  if (!Number.isFinite(days) || days < 0) throw new Error('every_days must be a number of days, 0 or more');
  return days;
};

function listAction(action: string): string {
  const { contacts } = useContacts.getState();
  if (action === 'due') {
    const due = dueContacts(contacts);
    return due.length ? due.map((d) => `${d.contact.name}${d.contact.role ? ` (${d.contact.role})` : ''}: ${d.reason}`).join('\n') : 'Nobody is due.';
  }
  return contacts.length ? contacts.map((c) => `${c.name}${c.role ? ` (${c.role})` : ''}. Last contact ${day(c.lastContact)}.${c.nextStep ? ` Next: ${c.nextStep}.` : ''}`).join('\n') : 'No people saved yet.';
}

function addAction(args: Record<string, unknown>, name: string): string {
  const store = useContacts.getState();
  const found = findContact(store.contacts, name);
  if (found?.name.toLowerCase() === name.toLowerCase()) return `${found.name} is already saved.`;
  const c = newContact(name, { role: str(args.role), nextStep: str(args.next_step), nextDate: when(args.next_date), everyDays: daysArg(args.every_days) ?? 0 });
  return store.add(c) ? `Saved ${c.name}.` : `The list is full (${MAX_CONTACTS} people). Remove someone first.`;
}

function personAction(action: string, args: Record<string, unknown>, found: Contact): string {
  const store = useContacts.getState();
  if (action === 'log') {
    const note = str(args.note);
    if (!note) throw new Error('Missing required parameter: note');
    store.log(found.id, note);
    return `Logged a contact with ${found.name}.`;
  }
  if (action === 'next') {
    const step = str(args.next_step).slice(0, 200);
    if (!step) throw new Error('Missing required parameter: next_step');
    store.update(found.id, { nextStep: step, nextDate: when(args.next_date) });
    return `Next step for ${found.name} saved.`;
  }
  if (action === 'show') return [`${found.name}${found.role ? `, ${found.role}` : ''}`, `Last contact ${day(found.lastContact)}`, found.nextStep ? `Next: ${found.nextStep}` : '', ...found.notes.slice(-8)].filter(Boolean).join('\n');
  throw new Error(`Unknown action: ${action}`);
}

export async function runCrmTool(args: Record<string, unknown>): Promise<string> {
  const action = str(args.action) || 'due';
  if (action === 'due' || action === 'list') return listAction(action);
  const name = str(args.name);
  if (!name) throw new Error('Missing required parameter: name');
  if (action === 'add') return addAction(args, name);
  const found = findContact(useContacts.getState().contacts, name);
  if (!found) return `No single person matches "${name}". Use list to see who is saved, or add them first.`;
  return personAction(action, args, found);
}

export const CRM_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'people_crm', name: 'people_crm', displayName: 'People to keep in touch with', icon: 'users',
    description: 'A private list of people to keep in touch with. Actions: add (name, role, every_days, next_step, next_date), log (name, note: what was said), next (name, next_step, next_date), show (name), list, due (who needs a check-in now). Stays on this device.',
    parameters: {
      action: { type: 'string', description: 'add, log, next, show, list or due (default due)' },
      name: { type: 'string', description: 'The person' },
      role: { type: 'string', description: 'Who they are, in a few words' },
      note: { type: 'string', description: 'What was said, for log' },
      next_step: { type: 'string', description: 'What to do next' },
      next_date: { type: 'string', description: 'When, as YYYY-MM-DD' },
      every_days: { type: 'number', description: 'Check in after this many days without contact' },
    },
  },
];
