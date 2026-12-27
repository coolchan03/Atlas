/**
 * The chat tool for built-in sales outreach in a Business project: list prospects, add a prospect found from a real
 * source, save a draft, add a note, record a reply or an opt-out. It never approves, sends, deletes or pauses anything:
 * those are the person's clicks in the Sales outreach screen.
 */
import type { ToolDefinition } from '../services/tools/types';
import { useProjectStore } from '../stores/projectStore';
import { isProtectedProjectUnlocked } from '../stores/protectionState';
import { PROSPECT_STAGES, findProspect, isEmail, stageLabel, type Prospect, type ProspectStage } from './outreach';
import { useOutreach } from './outreachStore';

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

const PERSON_ONLY = new Set(['approve', 'send', 'sent', 'delete', 'remove', 'pause', 'resume']);

function addAction(args: Record<string, unknown>, projectId?: string): string {
  const name = str(args.name);
  if (!name) throw new Error('Missing required parameter: name');
  const email = str(args.email);
  if (email && !isEmail(email)) throw new Error('email is not a valid address');
  const result = useOutreach.getState().add({
    name, company: args.company, email, source: args.source, notes: args.notes,
  }, projectId);
  if (result.duplicate) return `${result.prospect.name} is already on the list (${stageLabel(result.prospect.stage)}).`;
  if (result.full) return 'The prospect list is full (500). Remove someone in the Sales outreach screen first.';
  return `Saved ${result.prospect.name}${result.prospect.company ? ` at ${result.prospect.company}` : ''} as new. Nothing was sent.`;
}

function updateAction(action: string, args: Record<string, unknown>, scope: { target: Prospect; projectId?: string }): string {
  const { target, projectId } = scope;
  const put = (p: Prospect) => useOutreach.getState().put(p, projectId);
  const now = Date.now();
  if (action === 'draft') {
    const draft = str(args.body);
    if (!draft) throw new Error('Missing required parameter: body');
    if (target.stage === 'opt_out') return `${target.name} has opted out, so no draft is allowed.`;
    put({ ...target, draft, subject: str(args.subject) || target.subject, stage: 'drafted', updatedAt: now });
    return `Draft saved for ${target.name}. Ask the person to review and approve it in the Sales outreach screen; this tool cannot send.`;
  }
  if (action === 'note') {
    const note = str(args.note);
    if (!note) throw new Error('Missing required parameter: note');
    put({ ...target, notes: target.notes ? `${target.notes}\n${note}` : note, updatedAt: now });
    return `Note added for ${target.name}.`;
  }
  if (action === 'replied') {
    if (target.stage === 'opt_out') return `${target.name} has opted out; the record stays opted out.`;
    put({ ...target, stage: 'replied', updatedAt: now });
    return `${target.name} is marked as replied. Draft any answer for the person to review and send themselves.`;
  }
  if (action === 'opt_out') {
    put({ ...target, stage: 'opt_out', updatedAt: now });
    return `${target.name} is opted out. No further drafts will be made or sent.`;
  }
  throw new Error(`Unknown action: ${action}`);
}

export async function runOutreachTool(args: Record<string, unknown>, projectId?: string): Promise<string> {
  if (projectId && useProjectStore.getState().getProject(projectId)?.kind !== 'business') {
    throw new Error('Sales outreach records can only be used in a Business project.');
  }
  if (projectId && useProjectStore.getState().getProject(projectId)?.pinVerifier && !isProtectedProjectUnlocked(projectId)) {
    throw new Error('Unlock this project with its PIN to use its sales outreach records.');
  }
  const action = str(args.action) || 'list';
  if (PERSON_ONLY.has(action)) {
    throw new Error('Approving, sending, deleting and pausing are the person\'s steps in the Sales outreach screen. This tool cannot do them.');
  }
  const list = useOutreach.getState().getProspects(projectId);
  if (action === 'list') {
    const stage = str(args.stage) as ProspectStage;
    if (stage && !PROSPECT_STAGES.some((s) => s.id === stage)) throw new Error(`stage must be one of ${PROSPECT_STAGES.map((s) => s.id).join(', ')}`);
    const shown = stage ? list.filter((p) => p.stage === stage) : list;
    if (!shown.length) return stage ? `No prospects are ${stageLabel(stage).toLowerCase()}.` : 'No prospects saved yet. Add one with a real name and source first.';
    return shown.map((p) => `${p.name}${p.company ? ` (${p.company})` : ''} — ${stageLabel(p.stage)}${p.email ? ` — ${p.email}` : ''}${p.draft ? ` — draft: ${p.subject || '(no subject)'}` : ''}`).join('\n');
  }
  if (action === 'add') return addAction(args, projectId);
  const who = str(args.prospect) || str(args.name);
  if (!who) throw new Error('Missing required parameter: prospect');
  const target = findProspect(list, who);
  if (!target) return `No single prospect matches "${who}". Use list to see them.`;
  return updateAction(action, args, { target, projectId });
}

export const SALES_OUTREACH_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'sales_outreach', name: 'sales_outreach', displayName: 'Sales outreach', icon: 'send',
    description: 'The Business project\'s built-in sales outreach list: prospects, drafts and replies. Actions: list (optional stage: new/drafted/approved/sent/replied/opt_out), add (name, company, email, source, notes; use only real details found in a source), draft (prospect, subject, body; saves a draft for the person to approve; never sends), note (prospect, note), replied (prospect), opt_out (prospect). Never approve, send, delete or pause: those are the person\'s clicks in the Sales outreach screen. Never invent a person, email, quote or result.',
    parameters: {
      action: { type: 'string', description: 'list, add, draft, note, replied or opt_out (default list)' },
      prospect: { type: 'string', description: 'The prospect\'s name, company or email (for draft, note, replied, opt_out)' },
      name: { type: 'string', description: 'The prospect\'s name (for add)' },
      company: { type: 'string', description: 'Company name (for add)' },
      email: { type: 'string', description: 'Public email address, only if a source shows it (for add)' },
      source: { type: 'string', description: 'Link or note that shows where the facts came from (for add)' },
      notes: { type: 'string', description: 'Short facts about the person and why they fit (for add)' },
      subject: { type: 'string', description: 'Email subject (for draft)' },
      body: { type: 'string', description: 'The draft message (for draft)' },
      note: { type: 'string', description: 'A short note to add (for note)' },
      stage: { type: 'string', description: 'Filter for list: new, drafted, approved, sent, replied or opt_out' },
    },
  },
];
