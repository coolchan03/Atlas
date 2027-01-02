/**
 * Runs one lead search, saves the new leads and builds the plain text the chat and notices show.
 * Used by the find_leads tool, the leads card and the scheduled daily lead watch. Business project searches
 * use the saved Business Profile for the default words and for fit evidence, skip project records already
 * known, and keep a resumable run record so the same search never adds a lead twice.
 */
import { fetchLeadsOnline, type LeadKind, type WebSearcher } from './searchLeads';
import type { Lead, LeadSource } from './publicLeads';
import { leadScope, leadSearchRunId, projectLeadRecords, useLeads, type StoredLead } from './leadStore';
import { buildProfileSearchQuery, dedupeAgainstRecords, type BusinessProfile, type ExistingRecord } from '../business/leadPipeline';

export type { LeadKind } from './searchLeads';

export interface FindLeadsInput {
  query: string;
  kind?: LeadKind;
  area?: string;
  projectId?: string;
  /** Set false to look without saving. Default true. */
  save?: boolean;
  webSearch?: WebSearcher;
  now?: number;
  /** Optional profile override; when absent the saved profile of the Business project is used. */
  profile?: BusinessProfile;
}

export interface LeadDuplicateNote {
  title: string;
  url: string;
  kind: ExistingRecord['kind'];
  name: string;
}

export interface LeadSearchResult {
  query: string;
  kind: LeadKind;
  found: Lead[];
  /** Leads not stored before this search. */
  fresh: StoredLead[];
  failed: string[];
  receivedAt: number;
  /** Existing project clients, prospects or contacts that matched a found lead; these are not stored again. */
  duplicates?: LeadDuplicateNote[];
  /** True when the saved Business Profile supplied the search words or fit scoring. */
  profileUsed?: boolean;
  runId?: string;
}

const SOURCE_LABEL: Record<LeadSource, string> = {
  reddit: 'Reddit', craigslist: 'Craigslist', hackernews: 'Hacker News', remotive: 'Remotive', web: 'Public web', minutes: 'Public meeting minutes',
};

export const leadSourceLabel = (source: LeadSource): string => SOURCE_LABEL[source] ?? 'Public web';

/** The saved Business Profile for a project, when the profile module is available. */
export function businessProfileFor(projectId?: string): BusinessProfile | undefined {
  if (!projectId) return undefined;
  try {
    const { useProjectStore } = require('../stores/projectStore') as typeof import('../stores/projectStore');
    if (useProjectStore.getState().getProject(projectId)?.kind !== 'business') return undefined;
    const mod = require('../business/businessProfile') as typeof import('../business/businessProfile');
    return mod.getBusinessProfile(projectId);
  } catch {
    return undefined;
  }
}

/** The search words to use when the person leaves the query empty: the Business Profile, ideal client or job wishes. */
export function defaultLeadQuery(kind: LeadKind, projectId?: string): string {
  if (kind === 'jobs') {
    const { useJobPreferences } = require('../jobs/jobPreferences') as typeof import('../jobs/jobPreferences');
    const p = useJobPreferences.getState().preferences;
    return [p.roles, p.locations].map((s) => s.trim()).filter(Boolean).join(' ').trim();
  }
  const profile = businessProfileFor(projectId);
  const fromProfile = profile ? buildProfileSearchQuery(profile) : '';
  if (fromProfile) return fromProfile;
  const { usePractice } = require('../practice/practiceStore') as typeof import('../practice/practiceStore');
  const { useProjectStore } = require('../stores/projectStore') as typeof import('../stores/projectStore');
  const project = projectId ? useProjectStore.getState().getProject(projectId) : undefined;
  const ws = usePractice.getState().getWorkspace(project?.kind === 'business' ? projectId : undefined);
  return [ws.idealClient, ws.business].map((s) => s.trim()).filter(Boolean).join(' ').trim();
}

/** Searches the public sources, saves new leads unless save is false, and returns what was found. */
export async function runLeadSearch(input: FindLeadsInput): Promise<LeadSearchResult> {
  const kind = input.kind ?? 'clients';
  const profile = input.profile ?? (kind === 'clients' ? businessProfileFor(input.projectId) : undefined);
  const query = input.query.trim() || defaultLeadQuery(kind, input.projectId);
  const receivedAt = input.now ?? Date.now();
  if (!query) return { query, kind, found: [], fresh: [], failed: [], receivedAt };
  const records = input.projectId ? projectLeadRecords(input.projectId) : {};
  const runId = leadSearchRunId({ kind, query, area: input.area, projectId: input.projectId });
  const store = useLeads.getState();
  if (input.save !== false) {
    store.beginSearch({
      id: runId, scope: leadScope(input.projectId), query, kind, ...(input.area?.trim() ? { area: input.area.trim() } : {}),
      startedAt: receivedAt, status: 'running', found: 0, fresh: 0, skippedDuplicates: 0, failedSources: [],
    });
  }
  let fetched: Awaited<ReturnType<typeof fetchLeadsOnline>>;
  try {
    fetched = await fetchLeadsOnline({
      query, kind, area: input.area, webSearch: input.webSearch, includeSocial: true,
    });
  } catch (error) {
    if (input.save !== false) {
      useLeads.getState().finishSearch(runId, { status: 'failed', found: 0, fresh: 0, skippedDuplicates: 0, failedSources: [String((error as Error)?.message ?? 'search failed')], now: receivedAt });
    }
    throw error;
  }
  const { leads, failed } = fetched;
  const dupes = dedupeAgainstRecords(leads, records).duplicates;
  const duplicates: LeadDuplicateNote[] = dupes.map(({ lead, duplicate }) => ({
    title: lead.title, url: lead.url, kind: duplicate.kind, name: duplicate.name,
  }));
  if (input.save === false) {
    return { query, kind, found: leads, fresh: [], failed, receivedAt, duplicates, profileUsed: !!profile };
  }
  const fresh = useLeads.getState().ingest(leads, { query, projectId: input.projectId, now: receivedAt, ...(profile ? { profile } : {}), ...(input.projectId ? { records } : {}) });
  useLeads.getState().markChecked(input.projectId, receivedAt);
  useLeads.getState().finishSearch(runId, {
    status: 'done', found: leads.length, fresh: fresh.length,
    skippedDuplicates: Math.max(0, leads.length - fresh.length), failedSources: failed, now: receivedAt,
  });
  return { query, kind, found: leads, fresh, failed, receivedAt, duplicates, profileUsed: !!profile, runId };
}

const clip = (text: string, n: number): string => (text.length > n ? `${text.slice(0, n - 1)}…` : text);

/** Plain lines for one lead: source, title, link, a short piece of the post, access scope and match details. */
export function formatLeadLines(leads: Array<Lead | StoredLead>, limit = 12): string {
  return leads.slice(0, limit).map((lead, i) => {
    const where = lead.source === 'web' ? `${leadSourceLabel(lead.source)} (${lead.place})` : leadSourceLabel(lead.source);
    const snippet = lead.snippet ? `\n   ${clip(lead.snippet, 180)}` : '';
    const stored = lead as StoredLead;
    const scope = stored.accessScope ?? 'public-only';
    const found = typeof stored.foundAt === 'number' && Number.isFinite(stored.foundAt) ? new Date(stored.foundAt).toISOString().slice(0, 10) : 'unknown';
    const match = stored.qualification
      ? `; match: ${stored.qualification.matchedTerms.join(', ') || 'source result'} (${Math.round(stored.qualification.score * 100)}%)`
      : '';
    const fit = typeof stored.fitConfidence === 'number'
      ? `\n   Fit: ${Math.round(stored.fitConfidence * 100)}% (${stored.evidenceKind === 'direct' ? 'direct evidence' : 'inferred'})${stored.reviewState === 'needs-review' ? '; needs human review' : ''}. ${stored.fitRationale ?? ''}`.trimEnd()
      : '';
    return `${i + 1}. [${where}] ${lead.title}\n   ${lead.url}${snippet}\n   Access: ${scope}; found: ${found}${match}${fit}`;
  }).join('\n');
}

/** The text of the scheduled check: only the new leads, with the source of each. */
export function formatLeadReport(result: LeadSearchResult): string {
  const what = result.kind === 'jobs' ? 'job leads' : 'client leads';
  const heading = result.fresh.length
    ? `Found ${result.fresh.length} new ${what} for "${result.query}".`
    : `No new ${what} for "${result.query}" this time (${result.found.length} public posts matched, all seen before).`;
  const lines = result.fresh.length ? `\n\n${formatLeadLines(result.fresh)}` : '';
  const failed = result.failed.length ? `\n\nCould not read: ${result.failed.join(', ')}.` : '';
  const next = result.fresh.length
    ? '\n\nOpen Find clients or Job applications to save a lead. Public and search-indexed sources only; no private groups; Atlantis did not contact anyone.'
    : '';
  return `${heading}${lines}${failed}${next}`;
}

/** Creates one daily lead check, or says one like it already exists. Uses the saved query or profile. */
export function createLeadWatch(input: { query?: string; kind?: LeadKind; area?: string; projectId?: string }, time?: { hour: number; minute: number }): string {
  const { useSchedule } = require('../schedule/store') as typeof import('../schedule/store');
  const { parseClock } = require('../schedule/due') as typeof import('../schedule/due');
  const kind = input.kind ?? 'clients';
  const query = (input.query ?? '').trim() || defaultLeadQuery(kind, input.projectId);
  if (!query) {
    return kind === 'jobs'
      ? 'Add the roles and places you want in Job applications first, or give the words to search for.'
      : 'Tell me who you want as clients first (your ideal client or Business Profile), or give the words to search for.';
  }
  const clock = time ?? parseClock('08:00') ?? { hour: 8, minute: 0 };
  const area = input.area?.trim() || undefined;
  const tasks = useSchedule.getState().tasks;
  const existing = tasks.find((t) => t.kind === 'leads' && t.enabled && t.prompt === query
    && (t.lead?.kind ?? 'clients') === kind && (t.lead?.projectId ?? '') === (input.projectId ?? '')
    && (t.lead?.area ?? '') === (area ?? ''));
  const timeText = `${String(clock.hour).padStart(2, '0')}:${String(clock.minute).padStart(2, '0')}`;
  if (existing) {
    const existingTime = `${String(existing.hour).padStart(2, '0')}:${String(existing.minute).padStart(2, '0')}`;
    return `A lead check for "${query}"${area ? ` in ${area}` : ''} is already set for ${existingTime} every day. Change it in Scheduled tasks.`;
  }
  const name = `${kind === 'jobs' ? 'Job leads' : 'Client leads'}: ${query}`.slice(0, 60);
  useSchedule.getState().add({
    name, kind: 'leads', prompt: query, repeat: 'daily', hour: clock.hour, minute: clock.minute,
    lead: { kind, ...(area ? { area } : {}), ...(input.projectId ? { projectId: input.projectId } : {}) },
  });
  return `Saved a daily lead check for "${query}" at ${timeText}. Each day it searches public posts on Reddit, Hacker News${kind === 'jobs' ? ', Remotive' : ''}, Craigslist when an area is set, and public search-indexed results. It does not log in, read private groups or send outreach; it tells you when new public leads match.`;
}
