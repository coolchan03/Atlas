/** Sales outreach prospects, kept on the device and kept apart for each Business project. */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { registerProjectCleaner } from '../stores/storeRefs';
import { MAX_PROSPECTS, duplicateOf, newProspect, type Prospect, type ProspectInput } from './outreach';

const EMPTY: Prospect[] = [];

/** A project's own list, or the device list when no project is named. */
export const projectKey = (projectId?: string): string => projectId || 'device';
export const prospectsOf = (byProject: Record<string, Prospect[]>, projectId?: string): Prospect[] =>
  byProject[projectKey(projectId)] ?? EMPTY;

interface OutreachState {
  byProject: Record<string, Prospect[]>;
  /** Ids of deleted prospects, so merging another device does not bring them back. */
  removed?: string[];
  getProspects: (projectId?: string) => Prospect[];
  /** Adds a prospect. Returns the saved record, or an existing duplicate. */
  add: (input: ProspectInput, projectId?: string) => { prospect: Prospect; duplicate: boolean; full: boolean };
  put: (p: Prospect, projectId?: string) => void;
  remove: (id: string, projectId?: string) => void;
}

export const useOutreach = create<OutreachState>()(persist((set, get) => ({
  byProject: {},
  getProspects: (projectId) => prospectsOf(get().byProject, projectId),
  add: (input, projectId) => {
    const key = projectKey(projectId);
    const list = prospectsOf(get().byProject, projectId);
    const existing = duplicateOf(list, input);
    if (existing) return { prospect: existing, duplicate: true, full: false };
    if (list.length >= MAX_PROSPECTS) {
      return { prospect: newProspect(input), duplicate: false, full: true };
    }
    const prospect = newProspect(input);
    set((s) => ({ byProject: { ...s.byProject, [key]: [prospect, ...prospectsOf(s.byProject, projectId)] } }));
    return { prospect, duplicate: false, full: false };
  },
  put: (p, projectId) => {
    const key = projectKey(projectId);
    set((s) => ({
      byProject: { ...s.byProject, [key]: prospectsOf(s.byProject, projectId).map((x) => (x.id === p.id ? { ...p, updatedAt: Date.now() } : x)) },
    }));
  },
  remove: (id, projectId) => {
    const key = projectKey(projectId);
    set((s) => ({ removed: [...(s.removed ?? []), id].slice(-5000), byProject: { ...s.byProject, [key]: prospectsOf(s.byProject, projectId).filter((x) => x.id !== id) } }));
  },
}), {
  name: 'atlas-outreach',
  storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ byProject: s.byProject, removed: s.removed }),
}));

registerProjectCleaner('outreach', (projectId) => {
  useOutreach.setState((state: any) => {
    const byProject = { ...state.byProject };
    delete byProject[projectId];
    return { byProject };
  });
});
