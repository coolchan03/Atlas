/**
 * The chat tool for finding clients and job leads. It searches public posts and listings, saves new leads
 * on the device, turns a lead into a practice client, a sales prospect or a job application, and sets a
 * daily check. It never logs in, never sends and never contacts anyone.
 */
import type { ToolDefinition } from '../services/tools/types';
import { useLeads, type LeadSavedAs, type LeadStatus, type StoredLead } from './leadStore';
import { leadPageKey } from './publicLeads';
import { createLeadWatch, defaultLeadQuery, formatLeadLines, runLeadSearch, leadSourceLabel, type LeadKind } from './runLeadSearch';
import { parseClock } from '../schedule/due';
import { useProjectStore } from '../stores/projectStore';
import { isProtectedProjectUnlocked } from '../stores/protectionState';

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const KINDS: LeadKind[] = ['clients', 'jobs'];
const SAVES: LeadSavedAs[] = ['client', 'prospect', 'job'];
const STATUSES: LeadStatus[] = ['new', 'saved', 'dismissed'];

/** Outreach is never sent by lead discovery: it only saves a prospect and drafts stay for the person to review and send. */
export const LEAD_OUTREACH_BOUNDARY = 'drafts-only-no-send' as const;

function findStored(projectId: string | undefined, id: string, url: string): StoredLead | undefined {
  const leads = useLeads.getState().leads(projectId);
  const key = leadPageKey(url);
  return leads.find((l) => (id && l.id === id) || (key && leadPageKey(l.url) === key));
}

function businessScope(projectId?: string): string | undefined {
  if (!projectId) return undefined;
  return useProjectStore.getState().getProject(projectId)?.kind === 'business' ? projectId : undefined;
}

function saveAsJob(lead: StoredLead, projectId?: string): string {
  const { newJob } = require('../jobs/jobs') as typeof import('../jobs/jobs');
  const { useJobs } = require('../jobs/jobStore') as typeof import('../jobs/jobStore');
  const posting = `${lead.title}\n\nFound on ${leadSourceLabel(lead.source)}${lead.place ? ` (${lead.place})` : ''}: ${lead.url}${lead.snippet ? `\n\n${lead.snippet}` : ''}`;
  const job = newJob({
    posting,
    title: lead.title.slice(0, 120),
    ...(lead.source === 'remotive' || (lead.source === 'web' && lead.place !== 'Facebook') ? { company: lead.place } : {}),
    link: lead.url,
  });
  if (!useJobs.getState().add(job)) return 'The job list is full. Remove some jobs first.';
  useLeads.getState().setSavedAs(lead.id, 'job', projectId);
  return `Saved "${job.title}" at ${job.company} in Job applications. Open it to research the company, tailor your resume and write a cover letter.`;
}

function saveAsPractice(lead: StoredLead, projectId?: string): string {
  const { newClient } = require('../practice/clients') as typeof import('../practice/clients');
  const { usePractice } = require('../practice/practiceStore') as typeof import('../practice/practiceStore');
  const scope = businessScope(projectId);
  const notes = `Found on ${leadSourceLabel(lead.source)}${lead.place ? ` (${lead.place})` : ''}: ${lead.url}${lead.snippet ? `\n${lead.snippet}` : ''}`;
  const client = newClient(lead.title.slice(0, 80), { stage: 'lead' });
  client.notes = notes.slice(0, 2000);
  if (!usePractice.getState().add(client, scope)) return 'The client list is full. Remove some clients first.';
  useLeads.getState().setSavedAs(lead.id, 'client', projectId);
  return `Saved "${client.name}" as a lead in ${scope ? 'this business project' : 'My practice'}. Open it to add notes, deadlines or time.`;
}

function saveAsProspect(lead: StoredLead, projectId?: string): string {
  const { useOutreach } = require('../outreach/outreachStore') as typeof import('../outreach/outreachStore');
  const scope = businessScope(projectId);
  const matched = lead.qualification?.matchedTerms?.join(', ') || 'source result';
  const notes = `${lead.snippet ? `${lead.snippet}\n` : ''}Found on ${leadSourceLabel(lead.source)}${lead.place ? ` (${lead.place})` : ''}: ${lead.url}\nAccess: ${lead.accessScope ?? 'public-only'}; match: ${matched}. No message was sent.`;
  const result = useOutreach.getState().add({
    name: lead.title.slice(0, 80), company: lead.source === 'remotive' ? lead.place : '', source: lead.url, notes,
  }, scope);
  if (result.duplicate) {
    useLeads.getState().setSavedAs(lead.id, 'prospect', projectId);
    return `${result.prospect.name} is already in Sales outreach.`;
  }
  if (result.full) return 'The prospect list is full. Remove someone first.';
  useLeads.getState().setSavedAs(lead.id, 'prospect', projectId);
  return `Saved "${result.prospect.name}" in Sales outreach as new. Nothing was sent to this lead. Ask me to draft a first message for your review; Atlantis will not send it without your approval.`;
}

function saveLead(args: Record<string, unknown>, lead: StoredLead, projectId?: string): string {
  const kind = str(args.kind) === 'jobs' ? 'jobs' : 'clients';
  const as = (str(args.as) || (kind === 'jobs' ? 'job' : 'client')) as LeadSavedAs;
  if (!SAVES.includes(as)) throw new Error('as must be client, prospect or job');
  if (as === 'job') return saveAsJob(lead, projectId);
  if (as === 'prospect') return saveAsProspect(lead, projectId);
  return saveAsPractice(lead, projectId);
}

async function searchAction(args: Record<string, unknown>, projectId?: string): Promise<string> {
  const kind = KINDS.includes(str(args.kind) as LeadKind) ? (str(args.kind) as LeadKind) : 'clients';
  const query = str(args.query) || defaultLeadQuery(kind, projectId);
  if (!query) {
    return kind === 'jobs'
      ? 'Ask which roles and places the person wants, or ask them to fill in Job applications first.'
      : 'Ask who they want as clients (their ideal client and business), or ask for the words to search for.';
  }
  const result = await runLeadSearch({ query, kind, area: str(args.area), projectId });
  const failed = result.failed.length ? `\nCould not read: ${result.failed.join(', ')}.` : '';
  if (!result.found.length) {
    return `No public leads matched "${query}".${failed}\nOnly public pages are read: no login, nothing sent. Try other words or a Craigslist area.`;
  }
  const lines = formatLeadLines(result.fresh.length ? result.fresh : result.found);
  return `Found ${result.found.length} public leads for "${query}" (${result.fresh.length} new, saved on this device).\n\n${lines}${failed}\n\nAccess scope: public and search-indexed sources only. No login, no private groups, no contact or outreach was sent. Use action save with a lead id to save one as a client, prospect or job, or action watch to check every day.`;
}

function listAction(projectId?: string): string {
  const leads = useLeads.getState().leads(projectId).filter((l) => l.status !== 'dismissed');
  if (!leads.length) return 'No saved leads yet. Use action search with who you want as clients or the job you want.';
  const when = (at: number): string => (Number.isFinite(at) ? new Date(at).toISOString().slice(0, 10) : 'date unknown');
  const lines = leads.slice(0, 20).map((l, i) => {
    const match = l.qualification ? `; match: ${l.qualification.matchedTerms.join(', ') || 'source result'} (${Math.round(l.qualification.score * 100)}%)` : '';
    const scope = l.accessScope ?? 'public-only';
    return `${i + 1}. [${l.status}${l.savedAs ? ` as ${l.savedAs}` : ''}] ${l.title}\n   ${l.url} (origin: ${leadSourceLabel(l.source)}${l.place ? `, ${l.place}` : ''}; access: ${scope}; found ${when(l.foundAt)}; query "${l.query.slice(0, 40)}"${match})`;
  });
  return `Saved leads (${leads.length}) with their origin, access scope and match:\n${lines.join('\n')}`;
}

function watchAction(args: Record<string, unknown>, projectId?: string): string {
  const kind = str(args.kind) === 'jobs' ? 'jobs' : 'clients';
  const clock = parseClock(str(args.time) || '08:00');
  if (!clock) return 'The time was not clear. Give a time like 08:00.';
  return createLeadWatch({ query: str(args.query), kind, area: str(args.area), projectId }, clock);
}

function statusAction(args: Record<string, unknown>, lead: StoredLead, projectId?: string): string {
  const status = str(args.status) as LeadStatus;
  if (!STATUSES.includes(status)) throw new Error('status must be new, saved or dismissed');
  useLeads.getState().setStatus(lead.id, status, projectId);
  return `Lead "${lead.title}" is now ${status}.`;
}

/** Runs the find_leads tool for one action. */
export async function runLeadTool(args: Record<string, unknown>, projectId?: string): Promise<string> {
  if (projectId && useProjectStore.getState().getProject(projectId)?.pinVerifier && !isProtectedProjectUnlocked(projectId)) {
    throw new Error('Unlock this project with its PIN to use its leads.');
  }
  const action = str(args.action) || 'search';
  if (action === 'search') return searchAction(args, projectId);
  if (action === 'list') return listAction(projectId);
  if (action === 'watch') return watchAction(args, projectId);
  if (action === 'clear') {
    useLeads.getState().clearDismissed(projectId);
    return 'Removed the dismissed leads from the list.';
  }
  const id = str(args.id);
  const url = str(args.url);
  if (!id && !url) throw new Error('Missing required parameter: id (or url)');
  const lead = findStored(projectId, id, url);
  if (!lead) return `No saved lead matches "${id || url}". Use action list or search first.`;
  if (action === 'status') return statusAction(args, lead, projectId);
  if (action === 'save') return saveLead({ ...args, kind: str(args.kind) || (lead.url.includes('remotive.com') ? 'jobs' : 'clients') }, lead, projectId);
  throw new Error(`Unknown action: ${action}`);
}

export const LEAD_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'find_leads', name: 'find_leads', displayName: 'Find clients and job leads', icon: 'search',
    description: 'Find real client leads or job leads from public, search-indexed sources: Reddit public posts, Hacker News, Craigslist (with an area), Remotive job listings and public web search results (including public Facebook and LinkedIn pages that web search has indexed). It reads public pages only: it never logs in, never enters private groups or closed social communities, and never posts, emails, messages or contacts anyone automatically. Outreach is separate: it needs a connected account and a draft the person approves before anything is sent. Actions: search (query = who they want as clients or the job/role words; kind clients or jobs; optional area for Craigslist), list (saved leads), save (id, as client, prospect or job; kind jobs defaults to job, clients defaults to client), status (id, status new, saved or dismissed), watch (query, kind, area, time like 08:00 to check every day and tell the person about new leads), clear (drops dismissed leads). A daily watch saves new leads and shows a chat and a notice. When the query is empty it uses the Business project ideal client or the saved job wishes. Every saved lead keeps its source, found date, public-only access scope, matching words and duplicate check. Never invent leads: only use links the tool returns, and read a public page with read_url before describing details that are not in the result.',
    parameters: {
      action: { type: 'string', description: 'search, list, save, status, watch or clear (default search)' },
      query: { type: 'string', description: 'Who they want as clients or the job words to search for' },
      kind: { type: 'string', description: 'clients or jobs', enum: ['clients', 'jobs'] },
      area: { type: 'string', description: 'Craigslist area like newyork or leeds (optional)' },
      id: { type: 'string', description: 'The lead id from search or list, for save or status' },
      url: { type: 'string', description: 'The lead link, when the id is not known' },
      as: { type: 'string', description: 'Where to save the lead: client, prospect or job', enum: ['client', 'prospect', 'job'] },
      status: { type: 'string', description: 'new, saved or dismissed', enum: ['new', 'saved', 'dismissed'] },
      time: { type: 'string', description: 'Time for the daily check, like 08:00 (default 08:00)' },
    },
  },
];
