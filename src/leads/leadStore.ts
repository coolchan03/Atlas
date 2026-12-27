/**
 * Found leads, kept on the device and apart for each Business project. A lead keeps its source link and
 * status (new, saved or dismissed), so a later daily check can tell what is really new.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { leadPageKey, type Lead, type LeadAccessScope } from './publicLeads';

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
}

export const MAX_STORED_LEADS = 400;
const EMPTY: StoredLead[] = [];

export const leadScope = (projectId?: string): string => projectId || 'device';
export const leadsOf = (byProject: Record<string, StoredLead[]>, projectId?: string): StoredLead[] =>
  byProject[leadScope(projectId)] ?? EMPTY;


interface LeadState {
  byProject: Record<string, StoredLead[]>;
  lastCheckedAt: Record<string, number>;
  leads: (projectId?: string) => StoredLead[];
  /** Saves new leads, skipping ones already stored by id or page address. Returns what was truly new. */
  ingest: (leads: Lead[], meta: { query: string; projectId?: string; now?: number }) => StoredLead[];
  setStatus: (id: string, status: LeadStatus, projectId?: string) => void;
  setSavedAs: (id: string, savedAs: LeadSavedAs, projectId?: string) => void;
  clearDismissed: (projectId?: string) => void;
  markChecked: (projectId: string | undefined, at: number) => void;
}

export const useLeads = create<LeadState>()(persist((set, get) => ({
  byProject: {},
  lastCheckedAt: {},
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
      ids.add(lead.id);
      if (url) urls.add(url);
      fresh.push({
        ...lead,
        query: meta.query,
        foundAt: now,
        retrievedAt: now,
        accessScope: LEAD_ACCESS_SCOPE,
        qualification: qualifyLead(lead, meta.query),
        status: 'new',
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
        [key]: leadsOf(s.byProject, projectId).map((l) => (l.id === id ? { ...l, status } : l)),
      },
    }));
  },
  setSavedAs: (id, savedAs, projectId) => {
    const key = leadScope(projectId);
    set((s) => ({
      byProject: {
        ...s.byProject,
        [key]: leadsOf(s.byProject, projectId).map((l) => (l.id === id ? { ...l, savedAs, status: 'saved' } : l)),
      },
    }));
  },
  clearDismissed: (projectId) => {
    const key = leadScope(projectId);
    set((s) => ({
      byProject: { ...s.byProject, [key]: leadsOf(s.byProject, projectId).filter((l) => l.status !== 'dismissed') },
    }));
  },
  markChecked: (projectId, at) => set((s) => ({ lastCheckedAt: { ...s.lastCheckedAt, [leadScope(projectId)]: at } })),
}), {
  name: 'atlas-leads',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ byProject: s.byProject, lastCheckedAt: s.lastCheckedAt }),
}));
