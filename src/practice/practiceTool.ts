/** The chat tool for the person's practice: add a client or lead, add a deadline, log time, list what is due. */
import type { ToolDefinition } from '../services/tools/types';
import { CLIENT_STAGES, REPEATS, addDeadline, deadlinesSoon, dueWords, duration, logTime, newClient, parseDay, unbilled, type Client, type ClientStage } from './clients';
import { MAX_CLIENTS, usePractice } from './practiceStore';
import type { PracticeWorkspace } from './types';
import { dueRecords, registerSummary, saveRecord } from './register';
import { FILL_TEMPLATES } from './templateLibrary';
import { dayText } from './clients';
import { useProjectStore } from '../stores/projectStore';
import { isProtectedProjectUnlocked } from '../stores/protectionState';

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

export function findClient(clients: Client[], name: string): Client | null {
  const n = name.toLowerCase();
  const exact = clients.filter((c) => c.name.toLowerCase() === n);
  if (exact.length === 1) return exact[0];
  const hits = clients.filter((c) => c.name.toLowerCase().includes(n));
  return hits.length === 1 ? hits[0] : null;
}

function clientAction(action: string, args: Record<string, unknown>, scope: { client: Client; projectId?: string }): string {
  const { client: c, projectId } = scope;
  const { put } = usePractice.getState();
  if (action === 'deadline') {
    const what = str(args.what);
    if (!what) throw new Error('Missing required parameter: what');
    const due = parseDay(str(args.date));
    if (due === null) throw new Error('date must be a real date in YYYY-MM-DD form');
    const repeat = REPEATS.find((r) => r.id === str(args.repeat))?.id;
    if (str(args.repeat) && !repeat) throw new Error(`repeat must be one of ${REPEATS.map((r) => r.id).join(', ')}`);
    put(addDeadline(c, what, { due, repeat: repeat === 'once' ? undefined : repeat }), projectId);
    // Phone reminders never show a PIN-protected project's clients (see remindableClients), so do not promise one there.
    const reminder = projectId && useProjectStore.getState().getProject(projectId)?.pinVerifier
      ? 'This project has a PIN, so it shows in Atlantis but sends no phone reminder.'
      : 'A reminder comes three days before and on the day.';
    return `Deadline for ${c.name} saved: ${what} on ${str(args.date)}. ${reminder}`;
  }
  if (action === 'time') {
    const minutes = Number(args.minutes);
    if (!Number.isFinite(minutes) || Math.round(minutes) < 1) throw new Error('minutes must be a positive number of minutes');
    const what = str(args.what);
    if (!what) throw new Error('Missing required parameter: what');
    put(logTime(c, { minutes: Math.round(minutes), note: what }), projectId);
    return `Logged ${duration(Math.round(minutes))} for ${c.name}.`;
  }
  if (action === 'stage') {
    const stage = str(args.stage) as ClientStage;
    if (!CLIENT_STAGES.some((s) => s.id === stage)) throw new Error(`stage must be one of ${CLIENT_STAGES.map((s) => s.id).join(', ')}`);
    put({ ...c, stage, updatedAt: Date.now() }, projectId);
    return `${c.name} is now ${stage}.`;
  }
  if (action === 'show') {
    const open = unbilled(c).reduce((s, h) => s + h.minutes, 0);
    return [`${c.name} (${c.stage})`, c.services.length ? `Services: ${c.services.join(', ')}` : '', `Unbilled time: ${duration(open)}`, ...c.deadlines.filter((d) => !d.done).map((d) => `Due ${new Date(d.due).toDateString()}: ${d.label}`), c.notes].filter(Boolean).join('\n');
  }
  throw new Error(`Unknown action: ${action}`);
}

/** A dated post or task in the business calendar; the phone calendar is not touched. */
function planAction(args: Record<string, unknown>, projectId?: string): string {
  const what = str(args.what);
  if (!what) throw new Error('Missing required parameter: what');
  const kindArg = str(args.kind) || 'task';
  if (kindArg !== 'post' && kindArg !== 'task') throw new Error('kind must be post or task');
  const date = str(args.date);
  if (parseDay(date) === null) throw new Error('date must be a real date in YYYY-MM-DD form');
  const { records = [] } = usePractice.getState().getWorkspace(projectId);
  const kind = kindArg === 'post' ? 'post' as const : 'admin' as const;
  const next = saveRecord(records, { kind, title: what, due: date, status: '', fields: {} });
  usePractice.getState().setRecords(next, projectId);
  return `Saved "${what}" in the business calendar for ${date}. Nothing was added to the phone calendar.`;
}

/** One of the person's own or the built-in templates, so the model writes in their layout. */
function templateAction(name: string, projectId?: string): string {
  const own = (usePractice.getState().getWorkspace(projectId).records ?? []).filter((r) => r.kind === 'template' && r.fields.body).map((r) => ({ title: r.title, body: r.fields.body }));
  const all = [...own, ...FILL_TEMPLATES];
  const found = name ? all.find((t) => t.title.toLowerCase() === name.toLowerCase()) ?? all.find((t) => t.title.toLowerCase().includes(name.toLowerCase())) : undefined;
  return found ? `${found.title}\n\n${found.body}` : `Templates: ${all.map((t) => t.title).join(', ')}`;
}

/** The read-only lists that need no client name. */
function listAction(action: string, { clients, records = [] }: PracticeWorkspace): string | undefined {
  if (action === 'records') return registerSummary(records) || 'No open records yet. They are added under Practice, Records.';
  if (action === 'due') {
    const lines = [...deadlinesSoon(clients).map((d) => `${d.client.name}: ${d.deadline.label} ${dueWords(d.days)}`), ...dueRecords(records, dayText(Date.now()), 14).map((r) => `${r.title}: ${r.due}`)];
    return lines.join('\n') || 'Nothing is due in the next two weeks.';
  }
  if (action === 'list') return clients.map((c) => `${c.name} (${c.stage})`).join('\n') || 'No clients saved yet.';
  return undefined;
}

export async function runPracticeTool(args: Record<string, unknown>, projectId?: string): Promise<string> {
  if (projectId && useProjectStore.getState().getProject(projectId)?.kind !== 'business') {
    throw new Error('Practice client records can only be used in a Business project.');
  }
  // A locked project's records are sealed; reading them would look like an empty list, so say what is needed instead.
  if (projectId && useProjectStore.getState().getProject(projectId)?.pinVerifier && !isProtectedProjectUnlocked(projectId)) {
    throw new Error('Unlock this project with its PIN to use its client records.');
  }
  const action = str(args.action) || 'due';
  if (action === 'plan') return planAction(args, projectId);
  if (action === 'template') return templateAction(str(args.what), projectId);
  const listing = listAction(action, usePractice.getState().getWorkspace(projectId));
  if (listing !== undefined) return listing;
  const { clients } = usePractice.getState().getWorkspace(projectId);
  const name = str(args.client);
  if (!name) throw new Error('Missing required parameter: client');
  if (action === 'add') {
    if (findClient(clients, name)?.name.toLowerCase() === name.toLowerCase()) return `${name} is already saved.`;
    const stage = (str(args.stage) || 'lead') as ClientStage;
    if (!CLIENT_STAGES.some((s) => s.id === stage)) throw new Error(`stage must be one of ${CLIENT_STAGES.map((s) => s.id).join(', ')}`);
    const c = newClient(name, { stage, services: str(args.what) ? [str(args.what)] : [] });
    return usePractice.getState().add(c, projectId) ? `Saved ${c.name} as a ${c.stage}.` : `The list is full (${MAX_CLIENTS}).`;
  }
  const found = findClient(clients, name);
  if (!found) return `No single client matches "${name}". Use list to see them.`;
  return clientAction(action, args, { client: found, projectId });
}

export const PRACTICE_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'practice_clients', name: 'practice_clients', displayName: 'My practice', icon: 'briefcase',
    description: 'The person\'s own consulting, bookkeeping and tax clients. Actions: template (what = name, or empty to list; write in that layout), plan (what, date YYYY-MM-DD, kind post or task: keeps content and work plans in the business calendar, never the phone calendar), due (deadlines and records due in the next two weeks), records (open client work, meetings, decisions, admin, vendors, experiments and templates), list, add (client, stage lead/proposal/active/past, what = service), show (client), deadline (client, what, date YYYY-MM-DD, repeat once/monthly/quarterly/yearly), time (client, minutes, what), stage (client, stage). Stays on this device. Filing dates are the ones the person gives; never state a tax deadline as fact without a source.',
    parameters: {
      action: { type: 'string', description: 'due, template, plan, records, list, add, show, deadline, time or stage (default due)' },
      kind: { type: 'string', description: 'post or task, for plan' },
      client: { type: 'string', description: 'The client\'s name' },
      what: { type: 'string', description: 'What is due, the work done, or the service' },
      date: { type: 'string', description: 'YYYY-MM-DD, for deadline' },
      repeat: { type: 'string', description: 'once, monthly, quarterly or yearly, for deadline' },
      minutes: { type: 'number', description: 'Minutes worked, for time' },
      stage: { type: 'string', description: 'lead, proposal, active or past' },
    },
  },
];
