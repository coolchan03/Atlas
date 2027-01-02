/**
 * Found leads, kept on the device and apart for each Business project. A lead keeps its source link and
 * status (new, saved or dismissed), so a later daily check can tell what is really new. Business project leads
 * also keep profile fit evidence, a review flag, queue status, a next step with owner and due date, and an
 * outreach draft for the person to review. Nothing is ever sent from here.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { registerProjectCleaner } from '../stores/storeRefs';
import { leadPageKey, type Lead, type LeadAccessScope } from './publicLeads';
import {
  findDuplicateRecord, qualifyLeadForProfile, type EvidenceKind, type ExistingRecord, type LeadQueueStatus,
  type LeadReviewState, type ProjectRecords,
} from '../business/leadPipeline';
import type { BusinessProfile } from '../business/businessProfile';

export type LeadStatus = 'new' | 'saved' | 'dismissed';
export type LeadSavedAs = 'client' | 'prospect' | 'job';

/** Why a lead matched the search: the words and a plain score. Never a guarantee that the poster is buying. */
export interface LeadQualification {
  query: string;
  matchedTerms: string[];
  score: number;
  basis: 'query-match' | 'source-result';
}

/** Honest scope label: only public pages were read, without login or private groups. */
export const LEAD_ACCESS_SCOPE: LeadAccessScope = 'public-only';

const STOP_WORDS = new Set(['the', 'and', 'for', 'with', 'you', 'your', 'are', 'who', 'want', 'need', 'needs', 'from', 'that', 'this', 'have', 'has', 'our', 'their', 'looking', 'hire', 'hiring']);

/** Matches the search words against the lead title, snippet and place. Pure. */
export function qualifyLead(lead: Lead, query: string): LeadQualification {
  const terms = [...new Set(query.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP_WORDS.has(w)))];
  const haystack = `${lead.title} ${lead.snippet ?? ''} ${lead.place}`.toLowerCase();
  const matchedTerms = terms.filter((term) => haystack.includes(term));
  return {
    query,
    matchedTerms,
    score: terms.length ? Number((matchedTerms.length / terms.length).toFixed(2)) : 0,
    basis: matchedTerms.length ? 'query-match' : 'source-result',
  };
}

export interface StoredLead extends Lead {
  /** The search words that found this lead. */
  query: string;
  /** When this device found the lead. */
  foundAt: number;
  /** When this device read and stored the lead; always present for new records. */
  retrievedAt: number;
  /** Public source scope; logged-in groups and private chats are never read. */
  accessScope: LeadAccessScope;
  /** Why this lead matched the search. */
  qualification: LeadQualification;
  status: LeadStatus;
  savedAs?: LeadSavedAs;
  /** Profile fit evidence, when a Business Profile was saved at search time. */
  fitConfidence?: number;
  fitReasons?: string[];
  matchedProfileTerms?: string[];
  matchedSignals?: string[];
  exclusionReasons?: string[];
  evidenceKind?: EvidenceKind;
  evidenceQuote?: string;
  reviewState?: LeadReviewState;
  fitRationale?: string;
  /** Lead queue stage and follow-up plan. */
  queueStatus?: LeadQueueStatus;
  owner?: string;
  nextStep?: string;
  nextStepDue?: string;
  lastContactAt?: number;
  outreachDraft?: string;
  /** When the person last changed it; merging two devices keeps the later change. */
  updatedAt?: number;
}

/** One public lead search run, kept so a search can resume without duplicating stored leads or warnings. */
export interface LeadSearchRun {
  id: string;
  scope: string;
  query: string;
  kind: 'clients' | 'jobs';
  area?: string;
  startedAt: number;
  updatedAt: number;
  status: 'running' | 'done' | 'failed';
  found: number;
  fresh: number;
  skippedDuplicates: number;
  failedSources: string[];
}

/** The editable queue fields for one stored lead. */
export type LeadQueuePatch = Partial<Pick<StoredLead,
  'status' | 'queueStatus' | 'owner' | 'nextStep' | 'nextStepDue' | 'outreachDraft' | 'reviewState' | 'lastContactAt' | 'savedAs'
>>;

export const MAX_STORED_LEADS = 400;
const EMPTY: StoredLead[] = [];
const EMPTY_RUNS: Record<string, LeadSearchRun> = {};

export const leadScope = (projectId?: string): string => projectId || 'device';
export const leadsOf = (byProject: Record<string, StoredLead[]>, projectId?: string): StoredLead[] =>
  byProject[leadScope(projectId)] ?? EMPTY;

/** A stable run id for the same search in the same scope, so a resumed search finds its earlier run. */
export function leadSearchRunId(run: { kind: string; query: string; area?: string; projectId?: string }): string {
  const scope = leadScope(run.projectId);
  const key = `${run.kind}:${run.query.trim().toLowerCase()}:${String(run.area ?? '').trim().toLowerCase()}`;
  return `${scope}:${key.slice(0, 180)}`;
}

interface LeadState {
  byProject: Record<string, StoredLead[]>;
  /** Ids of cleared leads, so merging another device does not bring them back. */
  removed?: string[];
  lastCheckedAt: Record<string, number>;
  searchRuns: Record<string, LeadSearchRun>;
  leads: (projectId?: string) => StoredLead[];
  /** Saves new leads, skipping ones already stored by id or page address, and (when given) project records. Returns what was truly new. */
  ingest: (leads: Lead[], meta: { query: string; projectId?: string; now?: number; profile?: BusinessProfile; records?: ProjectRecords }) => StoredLead[];
  setStatus: (id: string, status: LeadStatus, projectId?: string) => void;
  setSavedAs: (id: string, savedAs: LeadSavedAs, projectId?: string) => void;
  /** Updates queue fields on one lead (status, stage, owner, next step, due date, outreach draft). */
  updateLead: (id: string, patch: LeadQueuePatch, projectId?: string) => void;
  clearDismissed: (projectId?: string) => void;
  markChecked: (projectId: string | undefined, at: number) => void;
  /** Creates or resumes the record of a public search run. Existing run fields are kept so a resumed run continues. */
  beginSearch: (run: Omit<LeadSearchRun, 'updatedAt'>) => LeadSearchRun;
  finishSearch: (id: string, patch: Pick<LeadSearchRun, 'status' | 'found' | 'fresh' | 'skippedDuplicates' | 'failedSources'> & { now?: number }) => LeadSearchRun | undefined;
}

export const useLeads = create<LeadState>()(persist((set, get) => ({
  byProject: {},
  lastCheckedAt: {},
  searchRuns: {},
  leads: (projectId) => leadsOf(get().byProject, projectId),
  ingest: (incoming, meta) => {
    const key = leadScope(meta.projectId);
    const existing = leadsOf(get().byProject, meta.projectId);
    const ids = new Set(existing.map((l) => l.id));
    const urls = new Set(existing.map((l) => leadPageKey(l.url)));
    const now = meta.now ?? Date.now();
    const fresh: StoredLead[] = [];
    for (const lead of incoming) {
      const url = leadPageKey(lead.url);
      if (ids.has(lead.id) || (url && urls.has(url))) continue;
      if (meta.records && findDuplicateRecord(lead, meta.records)) continue;
      ids.add(lead.id);
      if (url) urls.add(url);
      const fit = meta.profile ? qualifyLeadForProfile(lead, meta.profile, meta.query) : undefined;
      fresh.push({
        ...lead,
        query: meta.query,
        foundAt: now,
        retrievedAt: now,
        accessScope: LEAD_ACCESS_SCOPE,
        qualification: qualifyLead(lead, meta.query),
        status: 'new',
        ...(fit ? {
          fitConfidence: fit.fitConfidence, fitReasons: fit.fitReasons, matchedProfileTerms: fit.matchedProfileTerms,
          matchedSignals: fit.matchedSignals, exclusionReasons: fit.exclusionReasons, evidenceKind: fit.evidenceKind,
          ...(fit.evidenceQuote ? { evidenceQuote: fit.evidenceQuote } : {}), reviewState: fit.reviewState, fitRationale: fit.rationale,
          queueStatus: 'new' as const,
        } : {}),
      });
    }
    if (fresh.length) {
      const next = [...fresh, ...existing];
      // Keep the list bounded: drop dismissed leads first, then the oldest.
      while (next.length > MAX_STORED_LEADS) {
        const dismissed = next.map((l, i) => (l.status === 'dismissed' ? i : -1)).filter((i) => i >= 0);
        next.splice(dismissed.length ? dismissed[dismissed.length - 1] : next.length - 1, 1);
      }
      set((s) => ({ byProject: { ...s.byProject, [key]: next } }));
    }
    return fresh;
  },
  setStatus: (id, status, projectId) => {
    const key = leadScope(projectId);
    set((s) => ({
      byProject: {
        ...s.byProject,
        [key]: leadsOf(s.byProject, projectId).map((l) => (l.id === id ? { ...l, status, updatedAt: Date.now() } : l)),
      },
    }));
  },
  setSavedAs: (id, savedAs, projectId) => {
    const key = leadScope(projectId);
    set((s) => ({
      byProject: {
        ...s.byProject,
        [key]: leadsOf(s.byProject, projectId).map((l) => (l.id === id ? { ...l, savedAs, status: 'saved', updatedAt: Date.now() } : l)),
      },
    }));
  },
  updateLead: (id, patch, projectId) => {
    const key = leadScope(projectId);
    set((s) => ({
      byProject: {
        ...s.byProject,
        [key]: leadsOf(s.byProject, projectId).map((l) => (l.id === id ? { ...l, ...patch, updatedAt: Date.now() } : l)),
      },
    }));
  },
  clearDismissed: (projectId) => {
    const key = leadScope(projectId);
    set((s) => ({
      removed: [...(s.removed ?? []), ...leadsOf(s.byProject, projectId).filter((l) => l.status === 'dismissed').map((l) => l.id)].slice(-5000),
      byProject: { ...s.byProject, [key]: leadsOf(s.byProject, projectId).filter((l) => l.status !== 'dismissed') },
    }));
  },
  markChecked: (projectId, at) => set((s) => ({ lastCheckedAt: { ...s.lastCheckedAt, [leadScope(projectId)]: at } })),
  beginSearch: (run) => {
    const prior = (get().searchRuns ?? EMPTY_RUNS)[run.id];
    const kept: LeadSearchRun = prior
      ? { ...prior, query: run.query, ...(run.area ? { area: run.area } : {}), startedAt: prior.startedAt, updatedAt: run.startedAt, status: 'running' }
      : { ...run, updatedAt: run.startedAt };
    set((s) => ({ searchRuns: { ...(s.searchRuns ?? EMPTY_RUNS), [run.id]: kept } }));
    return kept;
  },
  finishSearch: (id, patch) => {
    const prior = (get().searchRuns ?? EMPTY_RUNS)[id];
    if (!prior) return undefined;
    const done: LeadSearchRun = {
      ...prior, status: patch.status, found: patch.found, fresh: prior.fresh + patch.fresh,
      skippedDuplicates: prior.skippedDuplicates + patch.skippedDuplicates, failedSources: patch.failedSources, updatedAt: patch.now ?? Date.now(),
    };
    set((s) => ({ searchRuns: { ...(s.searchRuns ?? EMPTY_RUNS), [id]: done } }));
    return done;
  },
}), {
  name: 'atlas-leads',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ byProject: s.byProject, lastCheckedAt: s.lastCheckedAt, removed: s.removed, searchRuns: s.searchRuns ?? EMPTY_RUNS }),
}));

registerProjectCleaner('leads', (projectId) => {
  useLeads.setState((state: any) => {
    const byProject = { ...state.byProject };
    delete byProject[projectId];
    const lastCheckedAt = { ...state.lastCheckedAt };
    delete lastCheckedAt[projectId];
    const searchRuns = { ...(state.searchRuns ?? {}) };
    for (const runId of Object.keys(searchRuns)) if (runId.startsWith(`${projectId}:`)) delete searchRuns[runId];
    return { byProject, lastCheckedAt, searchRuns };
  });
});

/** Existing project records a lead is checked against: practice clients, outreach prospects and CRM contacts. */
export function projectLeadRecords(projectId?: string): ProjectRecords {
  if (!projectId) return {};
  try {
    const { usePractice } = require('../practice/practiceStore') as typeof import('../practice/practiceStore');
    const { useOutreach } = require('../outreach/outreachStore') as typeof import('../outreach/outreachStore');
    const { useContacts } = require('../crm/contactStore') as typeof import('../crm/contactStore');
    return {
      clients: usePractice.getState().getWorkspace(projectId).clients,
      prospects: useOutreach.getState().getProspects(projectId),
      contacts: useContacts.getState().contacts.map((c) => ({ id: c.id, name: c.name, notes: c.notes.join('\n') })),
    };
  } catch {
    return {};
  }
}

export { findDuplicateRecord };
export type { ExistingRecord };
