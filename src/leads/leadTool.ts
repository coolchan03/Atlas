/**
 * The chat tool for finding clients and job leads. It searches public posts and listings, saves new leads
 * on the device, turns a lead into a practice client, a sales prospect or a job application, and sets a
 * daily check. In Business projects it scores leads against the saved Business Profile, keeps a reviewable
 * lead queue with next steps, drafts outreach in the saved brand voice, and reviews the pipeline.
 * It never logs in, never sends and never contacts anyone.
 */
import type { ToolDefinition } from '../services/tools/types';
import { useLeads, type LeadQueuePatch, type LeadSavedAs, type LeadStatus, type StoredLead } from './leadStore';
import { leadPageKey } from './publicLeads';
import { businessProfileFor, createLeadWatch, defaultLeadQuery, formatLeadLines, runLeadSearch, leadSourceLabel, type LeadKind } from './runLeadSearch';
import { parseClock } from '../schedule/due';
import { useProjectStore } from '../stores/projectStore';
import { isProtectedProjectUnlocked } from '../stores/protectionState';
import {
  LEAD_QUEUE_STATUSES, OUTREACH_DRAFT_BOUNDARY, buildPipelineView, draftOutreachInVoice, isIsoDay,
  queueStatusLabel, weeklyPipelineReview, type BusinessProfile, type LeadQueueStatus, type WeeklyMetrics, CONTACT_STAGES } from '../business/leadPipeline';

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const KINDS: LeadKind[] = ['clients', 'jobs'];
const SAVES: LeadSavedAs[] = ['client', 'prospect', 'job'];
const STATUSES: LeadStatus[] = ['new', 'saved', 'dismissed'];
const QUEUE_STAGES: LeadQueueStatus[] = LEAD_QUEUE_STATUSES.map((s) => s.id);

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
  const dupes = result.duplicates?.length
    ? `\n\nSkipped ${result.duplicates.length} lead${result.duplicates.length === 1 ? '' : 's'} already in this project's records: ${result.duplicates.slice(0, 6).map((d) => `${d.name} (${d.kind})`).join(', ')}.`
    : '';
  const profileNote = result.profileUsed
    ? '\n\nThe saved Business Profile supplied the search words and fit evidence. Check the confidence and review flag; a match is not a promise that the poster is buying.'
    : '';
  return `Found ${result.found.length} public leads for "${query}" (${result.fresh.length} new, saved on this device).\n\n${lines}${failed}${dupes}${profileNote}\n\nAccess scope: public and search-indexed sources only. No login, no private groups, no contact or outreach was sent. Use action save with a lead id to save one as a client, prospect or job, action next_step to plan a follow-up, action draft_outreach to draft a first message for review, or action watch to check every day.`;
}

function listAction(projectId?: string): string {
  const leads = useLeads.getState().leads(projectId).filter((l) => l.status !== 'dismissed');
  if (!leads.length) return 'No saved leads yet. Use action search with who you want as clients or the job you want.';
  const when = (at: number): string => (Number.isFinite(at) ? new Date(at).toISOString().slice(0, 10) : 'date unknown');
  const lines = leads.slice(0, 20).map((l, i) => {
    const match = l.qualification ? `; match: ${l.qualification.matchedTerms.join(', ') || 'source result'} (${Math.round(l.qualification.score * 100)}%)` : '';
    const scope = l.accessScope ?? 'public-only';
    const queue = l.queueStatus || l.nextStep || l.fitConfidence !== undefined
      ? `\n   Queue: ${queueStatusLabel(l.queueStatus)}${l.reviewState === 'needs-review' ? '; needs human review' : ''}${typeof l.fitConfidence === 'number' ? `; fit ${Math.round(l.fitConfidence * 100)}% (${l.evidenceKind === 'direct' ? 'direct' : 'inferred'})` : ''}${l.nextStep ? `; next step: ${l.nextStep}${l.nextStepDue ? ` due ${l.nextStepDue}` : ''}${l.owner ? ` (${l.owner})` : ''}` : ''}${l.outreachDraft ? '; outreach draft saved (not sent)' : ''}`
      : '';
    return `${i + 1}. [${l.status}${l.savedAs ? ` as ${l.savedAs}` : ''}] ${l.title}\n   ${l.url} (origin: ${leadSourceLabel(l.source)}${l.place ? `, ${l.place}` : ''}; access: ${scope}; found ${when(l.foundAt)}; query "${l.query.slice(0, 40)}"${match})${queue}`;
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

function nextStepAction(args: Record<string, unknown>, lead: StoredLead, projectId?: string): string {
  const patch: LeadQueuePatch = {};
  const nextStep = str(args.next_step);
  if (nextStep) patch.nextStep = nextStep.slice(0, 240);
  const due = str(args.due);
  if (due) {
    if (!isIsoDay(due)) throw new Error('due must be a real date in YYYY-MM-DD form.');
    patch.nextStepDue = due;
  }
  const owner = str(args.owner);
  if (owner) patch.owner = owner.slice(0, 80);
  const stage = str(args.stage || args.queue_status) as LeadQueueStatus;
  if (stage) {
    if (!QUEUE_STAGES.includes(stage)) throw new Error(`stage must be one of ${QUEUE_STAGES.join(', ')}`);
    patch.queueStatus = stage;
  }
  const review = str(args.review);
  if (review) {
    if (review !== 'clear' && review !== 'needs-review') throw new Error('review must be clear or needs-review');
    patch.reviewState = review;
  }
  if (str(args.stage || args.queue_status) && (CONTACT_STAGES as ReadonlyArray<string>).includes(stage)) {
    patch.lastContactAt = Date.now();
  }
  if (!Object.keys(patch).length) throw new Error('Give a next_step, due date, owner, stage or review to update.');
  useLeads.getState().updateLead(lead.id, patch, projectId);
  const updated = { ...lead, ...patch };
  return `Updated lead "${lead.title}": ${queueStatusLabel(updated.queueStatus)}${updated.nextStep ? `; next step: ${updated.nextStep}${updated.nextStepDue ? ` due ${updated.nextStepDue}` : ''}${updated.owner ? ` (owner ${updated.owner})` : ''}` : ''}. Nothing was sent.`;
}

function draftOutreachAction(lead: StoredLead, projectId?: string, alsoProspect = false): string {
  const profile = businessProfileFor(projectId) ?? ({} as BusinessProfile);
  const draft = draftOutreachInVoice(profile, lead);
  const full = `Subject: ${draft.subject}\n\n${draft.body}`;
  useLeads.getState().updateLead(lead.id, { outreachDraft: full }, projectId);
  let prospectNote = '';
  if (alsoProspect) {
    const { useOutreach } = require('../outreach/outreachStore') as typeof import('../outreach/outreachStore');
    const scope = businessScope(projectId);
    const result = useOutreach.getState().add({ name: lead.title.slice(0, 80), source: lead.url, notes: `${lead.snippet ?? ''}\nFit: ${lead.fitRationale ?? 'not scored'}. Draft only; nothing sent.` }, scope);
    if (!result.full) {
      useOutreach.getState().put({ ...result.prospect, subject: draft.subject, draft: draft.body, stage: result.prospect.stage === 'opt_out' ? 'opt_out' : 'drafted', updatedAt: Date.now() }, scope);
      useLeads.getState().updateLead(lead.id, { savedAs: 'prospect', status: 'saved' }, projectId);
      prospectNote = `\n\nSaved as a prospect in Sales outreach (${result.duplicate ? 'existing prospect updated' : 'new prospect'}) for review.`;
    } else {
      prospectNote = '\n\nThe prospect list is full, so the draft stays on the lead.';
    }
  }
  return `Draft outreach for "${lead.title}" in the saved brand voice (saved on the lead for review):\n\n${full}${prospectNote}\n\n${OUTREACH_DRAFT_BOUNDARY}${profile.contactRules?.length ? ` Contact rules from the profile: ${profile.contactRules.join('; ')}.` : ''}`;
}

function pipelineAction(args: Record<string, unknown>, projectId?: string): string {
  const leads = useLeads.getState().leads(projectId);
  const practice = require('../practice/practiceStore') as typeof import('../practice/practiceStore');
  const outreach = require('../outreach/outreachStore') as typeof import('../outreach/outreachStore');
  const scope = businessScope(projectId);
  const clients = practice.usePractice.getState().getWorkspace(scope).clients;
  const prospects = outreach.useOutreach.getState().getProspects(scope);
  const metrics: WeeklyMetrics = {};
  for (const key of ['replies', 'meetings', 'signedWork'] as const) {
    const value = Number(args[key]);
    if (Number.isFinite(value) && value >= 0) metrics[key] = Math.round(value);
  }
  const revenue = Number(args.revenue);
  if (Number.isFinite(revenue) && revenue >= 0) metrics.revenueCents = Math.round(revenue * 100);
  const review = weeklyPipelineReview({ leads, clients, prospects, metrics, now: Date.now() });
  const rows = buildPipelineView({ leads, clients, prospects }).slice(0, 20);
  const rowLines = rows.map((r) => `- [${r.source}] ${r.name} — ${r.stage}${r.owner ? `; owner ${r.owner}` : ''}${r.nextStep ? `; next: ${r.nextStep}${r.dueDate ? ` by ${r.dueDate}` : ''}` : ''}${r.lastContactAt ? `; last contact ${new Date(r.lastContactAt).toISOString().slice(0, 10)}` : ''}`).join('\n');
  const followUps = review.followUpsDue.length ? `\n\nFollow-ups due:\n${review.followUpsDue.map((f) => `- ${f.name}: ${f.nextStep} (due ${f.dueDate}${f.owner ? `, ${f.owner}` : ''})`).join('\n')}` : '';
  const gaps = review.dataGaps.length ? `\n\nData not entered yet:\n${review.dataGaps.map((g) => `- ${g}`).join('\n')}` : '';
  return `Weekly pipeline review (saved records and entered numbers only; never a forecast):\n${review.summaryLines.map((l) => `- ${l}`).join('\n')}${followUps}${gaps}\n\nPipeline:\n${rowLines || '- No leads, clients or prospects yet.'}\n\nNothing was sent to anyone.`;
}

const PIPELINE_ACTIONS = new Set(['pipeline', 'weekly_review']);

function assertLeadAccess(projectId?: string): void {
  if (projectId && useProjectStore.getState().getProject(projectId)?.pinVerifier && !isProtectedProjectUnlocked(projectId)) {
    throw new Error('Unlock this project with its PIN to use its leads.');
  }
}

function listOrClear(action: string, projectId?: string): string | undefined {
  if (action === 'list' || action === 'queue') return listAction(projectId);
  if (action !== 'clear') return undefined;
  useLeads.getState().clearDismissed(projectId);
  return 'Removed the dismissed leads from the list.';
}

/** Runs the find_leads tool for one action. */
export async function runLeadTool(args: Record<string, unknown>, projectId?: string): Promise<string> {
  assertLeadAccess(projectId);
  const action = str(args.action) || 'search';
  if (action === 'search') return searchAction(args, projectId);
  if (action === 'watch') return watchAction(args, projectId);
  if (PIPELINE_ACTIONS.has(action)) return pipelineAction(args, projectId);
  const listed = listOrClear(action, projectId);
  if (listed !== undefined) return listed;
  const id = str(args.id);
  const url = str(args.url);
  if (!id && !url) throw new Error('Missing required parameter: id (or url)');
  const lead = findStored(projectId, id, url);
  if (!lead) return `No saved lead matches "${id || url}". Use action list or search first.`;
  if (action === 'status') return statusAction(args, lead, projectId);
  if (action === 'save') return saveLead({ ...args, kind: str(args.kind) || (lead.url.includes('remotive.com') ? 'jobs' : 'clients') }, lead, projectId);
  if (action === 'next_step') return nextStepAction(args, lead, projectId);
  if (action === 'draft_outreach') return draftOutreachAction(lead, projectId, args.save_to_outreach === true || str(args.save_to_outreach) === 'true');
  throw new Error(`Unknown action: ${action}`);
}

export const LEAD_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'find_leads', name: 'find_leads', displayName: 'Find clients and job leads', icon: 'search',
    description: 'Find real client leads or job leads from public, search-indexed sources: Reddit public posts, Hacker News, Craigslist (with an area), Remotive job listings and public web search results (including public Facebook and LinkedIn pages that web search has indexed) and public government or civic meeting pages (public meeting minutes, agendas and public notices). It reads public pages only: it never logs in, never enters private groups or closed social communities, and never posts, emails, messages or contacts anyone automatically. It does not submit forms, join groups, bypass access controls, scrape private spaces or repeatedly contact a prospect without the person\'s explicit direction and the platform\'s rules. Outreach is separate: it needs a connected account and a draft the person approves before anything is sent; draft_outreach here only writes a draft for the person to review and send themselves, and nothing is sent. Actions: search (query = who they want as clients or the job/role words; kind clients or jobs; optional area for Craigslist; in a Business project the saved Business Profile supplies default words and scores fit, and existing project clients, prospects and contacts are skipped as duplicates), list or queue (saved leads with source, evidence, fit rationale, confidence, review flag, queue stage and next step), save (id, as client, prospect or job; kind jobs defaults to job, clients defaults to client), status (id, status new, saved or dismissed), next_step (id, next_step, due YYYY-MM-DD, owner, stage one of new/qualified/nurture/contacted/replied/meeting/signed/not-a-fit, review clear or needs-review), draft_outreach (id; writes a short first message in the saved brand voice on the lead for review; optional save_to_outreach=true also saves it as a drafted prospect; never sends), pipeline (weekly pipeline review with new candidates, qualified leads, follow-ups due, replies, meetings, signed work, conversion and revenue only where data exists; optional replies, meetings, signedWork, revenue numbers the person provides), watch (query, kind, area, time like 08:00 to check every day and tell the person about new leads), clear (drops dismissed leads). A daily watch saves new leads and shows a chat and a notice. When the query is empty it uses the Business Profile or ideal client, or the saved job wishes. Every saved lead keeps its source, found date, public-only access scope, matching words and duplicate check. Never invent leads, evidence, fit, metrics or revenue: only use links and facts the tool returns, and read a public page with read_url before describing details that are not in the result.',
    parameters: {
      action: { type: 'string', description: 'search, list, queue, save, status, next_step, draft_outreach, pipeline, watch or clear (default search)' },
      query: { type: 'string', description: 'Who they want as clients or the job words to search for' },
      kind: { type: 'string', description: 'clients or jobs', enum: ['clients', 'jobs'] },
      area: { type: 'string', description: 'Craigslist area like newyork or leeds (optional)' },
      id: { type: 'string', description: 'The lead id from search or list, for save, status, next_step or draft_outreach' },
      url: { type: 'string', description: 'The lead link, when the id is not known' },
      as: { type: 'string', description: 'Where to save the lead: client, prospect or job', enum: ['client', 'prospect', 'job'] },
      status: { type: 'string', description: 'new, saved or dismissed', enum: ['new', 'saved', 'dismissed'] },
      next_step: { type: 'string', description: 'For next_step: the next thing to do for this lead' },
      due: { type: 'string', description: 'For next_step: due date in YYYY-MM-DD form' },
      owner: { type: 'string', description: 'For next_step: who owns this follow-up' },
      stage: { type: 'string', description: 'For next_step: lead queue stage', enum: LEAD_QUEUE_STATUSES.map((s) => s.id) },
      review: { type: 'string', description: 'For next_step: clear or needs-review', enum: ['clear', 'needs-review'] },
      save_to_outreach: { type: 'string', description: 'For draft_outreach: true also saves the draft on a Sales outreach prospect for review', enum: ['true', 'false'] },
      replies: { type: 'string', description: 'For pipeline: replies the person counted outside Atlantis this week (optional)' },
      meetings: { type: 'string', description: 'For pipeline: meetings the person counted outside Atlantis this week (optional)' },
      signedWork: { type: 'string', description: 'For pipeline: signed work the person counted outside Atlantis this week (optional)' },
      revenue: { type: 'string', description: 'For pipeline: revenue amount the person entered (optional)' },
      time: { type: 'string', description: 'Time for the daily check, like 08:00 (default 08:00)' },
    },
  },
];
