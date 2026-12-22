/**
 * Found leads, kept on the device and apart for each Business project. A lead keeps its source link and
 * status (new, saved or dismissed), so a later daily check can tell what is really new.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Lead } from './publicLeads';

export type LeadStatus = 'new' | 'saved' | 'dismissed';
export type LeadSavedAs = 'client' | 'prospect' | 'job';

export interface StoredLead extends Lead {
  /** The search words that found this lead. */
  query: string;
  foundAt: number;
  status: LeadStatus;
  savedAs?: LeadSavedAs;
}

export const MAX_STORED_LEADS = 400;
const EMPTY: StoredLead[] = [];

export const leadScope = (projectId?: string): string => projectId || 'device';
export const leadsOf = (byProject: Record<string, StoredLead[]>, projectId?: string): StoredLead[] =>
  byProject[leadScope(projectId)] ?? EMPTY;

const pageKey = (url: string): string => url.replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase();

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
    const urls = new Set(existing.map((l) => pageKey(l.url)));
    const now = meta.now ?? Date.now();
    const fresh: StoredLead[] = [];
    for (const lead of incoming) {
      const url = pageKey(lead.url);
      if (ids.has(lead.id) || urls.has(url)) continue;
      ids.add(lead.id);
      if (url) urls.add(url);
      fresh.push({ ...lead, query: meta.query, foundAt: now, status: 'new' });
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
