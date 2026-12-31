/** The chat tool for the personal CRM: add a person, log a conversation, set the next step, list who is due. Everything stays on the device. */
import type { ToolDefinition } from '../services/tools/types';
import { dueContacts, findContact, newContact, type Contact } from './contacts';
import { MAX_CONTACTS, useContacts } from './contactStore';
import { localDay } from '../utils/localDay';

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const day = (ms?: number): string => (ms ? localDay(ms) : 'never');

const when = (v: unknown): number | undefined => { const t = str(v) ? Date.parse(str(v)) : NaN; return Number.isNaN(t) ? undefined : t; };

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
  const c = newContact(name, { role: str(args.role), nextStep: str(args.next_step), nextDate: when(args.next_date), everyDays: Number(args.every_days) || 0 });
  return store.add(c) ? `Saved ${c.name}.` : `The list is full (${MAX_CONTACTS} people). Remove someone first.`;
}

function personAction(action: string, args: Record<string, unknown>, found: Contact): string {
  const store = useContacts.getState();
  if (action === 'log') { store.log(found.id, str(args.note)); return `Logged a contact with ${found.name}.`; }
  if (action === 'next') { store.update(found.id, { nextStep: str(args.next_step).slice(0, 200), nextDate: when(args.next_date) }); return `Next step for ${found.name} saved.`; }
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
