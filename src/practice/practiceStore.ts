/** The practice's clients and settings, kept on the device. */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Client } from './clients';
import { useProjectStore } from '../stores/projectStore';
import type { PracticeWorkspace } from './types';
import { DEFAULT_LETTER_TEMPLATE } from './practiceKit';

export const MAX_CLIENTS = 500;

export type { PracticeWorkspace } from './types';

interface PracticeState extends PracticeWorkspace {
  getWorkspace: (projectId?: string) => PracticeWorkspace;
  add: (c: Client, projectId?: string) => boolean;
  put: (c: Client, projectId?: string) => void;
  remove: (id: string, projectId?: string) => void;
  set: (patch: Partial<Pick<PracticeWorkspace, 'business' | 'letterTemplate' | 'idealClient' | 'setupDone'>>, projectId?: string) => void;
}

export const usePractice = create<PracticeState>()(persist((set, get) => ({
  clients: [], business: '', letterTemplate: DEFAULT_LETTER_TEMPLATE, setupDone: [], idealClient: '',
  getWorkspace: (projectId) => {
    const state = get();
    if (!projectId) return state;
    return useProjectStore.getState().getProject(projectId)?.practiceWorkspace ?? emptyWorkspace();
  },
  add: (c, projectId) => {
    const workspace = get().getWorkspace(projectId);
    if (workspace.clients.length >= MAX_CLIENTS) return false;
    updateWorkspace(set, projectId, (current) => ({ ...current, clients: [c, ...current.clients] }));
    return true;
  },
  put: (c, projectId) => updateWorkspace(set, projectId, (current) => ({ ...current, clients: current.clients.map((x) => (x.id === c.id ? c : x)) })),
  remove: (id, projectId) => updateWorkspace(set, projectId, (current) => ({ ...current, clients: current.clients.filter((c) => c.id !== id) })),
  set: (patch, projectId) => updateWorkspace(set, projectId, (current) => ({ ...current, ...patch })),
}), {
  name: 'atlas-practice', storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ clients: s.clients, business: s.business, letterTemplate: s.letterTemplate, setupDone: s.setupDone, idealClient: s.idealClient }),
}));

const emptyWorkspace = (): PracticeWorkspace => ({ clients: [], business: '', letterTemplate: DEFAULT_LETTER_TEMPLATE, setupDone: [], idealClient: '' });
function updateWorkspace(set: (partial: Partial<PracticeState> | ((state: PracticeState) => Partial<PracticeState>)) => void, projectId: string | undefined, update: (workspace: PracticeWorkspace) => PracticeWorkspace): void {
  if (!projectId) { set((state) => update(state)); return; }
  const project = useProjectStore.getState().getProject(projectId);
  if (!project) throw new Error('This business project no longer exists.');
  const current = project.practiceWorkspace ?? emptyWorkspace();
  useProjectStore.getState().updateProject(projectId, { practiceWorkspace: update(current) });
}
