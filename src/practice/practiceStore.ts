/** The practice's clients and settings, kept on the device. */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Client } from './clients';
import type { BusinessRecord } from './register';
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
  /** Saves the business register; records left out are remembered as deleted, so a merge does not bring them back. */
  setRecords: (records: BusinessRecord[], projectId?: string) => void;
  set: (patch: Partial<Pick<PracticeWorkspace, 'business' | 'letterTemplate' | 'idealClient' | 'setupDone'>>, projectId?: string) => void;
  /** Moves the device-wide records into one project, so a business keeps a single tracker. Returns how many clients moved. */
  moveDeviceRecordsTo: (projectId: string) => number;
}

export const usePractice = create<PracticeState>()(persist((set, get) => ({
  clients: [], business: '', letterTemplate: DEFAULT_LETTER_TEMPLATE, setupDone: [], idealClient: '',
  getWorkspace: (projectId) => {
    const state = get();
    if (!projectId) return state;
    // The same empty workspace every time, so a screen that selects it does not re-render forever.
    return useProjectStore.getState().getProject(projectId)?.practiceWorkspace ?? EMPTY_WORKSPACE;
  },
  add: (c, projectId) => {
    const workspace = get().getWorkspace(projectId);
    if (workspace.clients.length >= MAX_CLIENTS) return false;
    updateWorkspace(set, projectId, (current) => ({ ...current, clients: [c, ...current.clients] }));
    return true;
  },
  put: (c, projectId) => updateWorkspace(set, projectId, (current) => {
    const before = current.clients.find((x) => x.id === c.id);
    const gone = before ? entryIds(before).filter((id) => !entryIds(c).includes(id)) : [];
    // Every change is stamped: merging two devices keeps the client edited last.
    return { ...current, ...alsoRemoved(current, gone), clients: current.clients.map((x) => (x.id === c.id ? { ...c, updatedAt: Date.now() } : x)) };
  }),
  remove: (id, projectId) => updateWorkspace(set, projectId, (current) => ({ ...current, ...alsoRemoved(current, [id]), clients: current.clients.filter((c) => c.id !== id) })),
  setRecords: (records, projectId) => updateWorkspace(set, projectId, (current) => {
    const kept = new Set(records.map((r) => r.id));
    const gone = (current.records ?? []).filter((r) => !kept.has(r.id)).map((r) => r.id);
    // A record brought back by Undo is no longer a deletion.
    const removed = [...(current.removed ?? []).filter((id) => !kept.has(id)), ...gone].slice(-5000);
    return { ...current, records, ...(removed.length || current.removed ? { removed } : {}) };
  }),
  set: (patch, projectId) => updateWorkspace(set, projectId, (current) => ({ ...current, ...patch })),
  moveDeviceRecordsTo: (projectId) => {
    if (useProjectStore.getState().getProject(projectId)?.kind !== 'business') throw new Error('Records can only move into a Business project.');
    const device = get();
    const { workspace, moved } = mergeWorkspaces(device, get().getWorkspace(projectId));
    updateWorkspace(set, projectId, () => workspace);
    const kept = device.clients.filter((c) => !moved.has(c.id));
    set({ clients: kept, ...(kept.length ? {} : { business: '', idealClient: '', setupDone: [], letterTemplate: DEFAULT_LETTER_TEMPLATE }) });
    return moved.size;
  },
}), {
  name: 'atlas-practice', storage: createJSONStorage(() => AsyncStorage),
  partialize: (s) => ({ clients: s.clients, records: s.records, business: s.business, letterTemplate: s.letterTemplate, setupDone: s.setupDone, idealClient: s.idealClient, removed: s.removed }),
}));

const entryIds = (c: Client): string[] => [...c.deadlines, ...c.hours, ...(c.invoices ?? [])].map((e) => e.id);
const alsoRemoved = (current: PracticeWorkspace, ids: string[]) => (ids.length ? { removed: [...(current.removed ?? []), ...ids].slice(-5000) } : {});

/**
 * The project's records with the device-wide ones added. Clients already in the project are not copied twice, and the list
 * stays within MAX_CLIENTS; anything left over stays in My Practice. Project settings win; empty ones take the device's.
 */
export function mergeWorkspaces(device: PracticeWorkspace, project: PracticeWorkspace): { workspace: PracticeWorkspace; moved: Set<string> } {
  const have = new Set(project.clients.map((c) => c.id));
  const room = Math.max(0, MAX_CLIENTS - project.clients.length);
  const incoming = device.clients.filter((c) => !have.has(c.id)).slice(0, room);
  const moved = new Set([...incoming.map((c) => c.id), ...device.clients.filter((c) => have.has(c.id)).map((c) => c.id)]);
  return {
    moved,
    workspace: {
      clients: [...project.clients, ...incoming],
      ...(project.records || device.records ? { records: [...(project.records ?? []), ...(device.records ?? []).filter((r) => !project.records?.some((x) => x.id === r.id))] } : {}),
      business: project.business || device.business,
      idealClient: project.idealClient || device.idealClient,
      letterTemplate: project.letterTemplate && project.letterTemplate !== DEFAULT_LETTER_TEMPLATE ? project.letterTemplate : device.letterTemplate,
      setupDone: [...new Set([...project.setupDone, ...device.setupDone])],
      ...(project.removed || device.removed ? { removed: [...new Set([...(project.removed ?? []), ...(device.removed ?? [])])] } : {}),
    },
  };
}

/**
 * Every client whose deadlines may be shown outside the app (phone reminders): the device-wide ones and those of each Business
 * project without a PIN. A PIN-protected project's clients are left out, so a reminder never puts them on the lock screen.
 */
export function remindableClients(): Client[] {
  const projects = useProjectStore.getState().projects.filter((p) => p.kind === 'business' && !p.pinVerifier);
  return [...usePractice.getState().clients, ...projects.flatMap((p) => p.practiceWorkspace?.clients ?? [])];
}

const emptyWorkspace = (): PracticeWorkspace => ({ clients: [], business: '', letterTemplate: DEFAULT_LETTER_TEMPLATE, setupDone: [], idealClient: '' });
const EMPTY_WORKSPACE: PracticeWorkspace = Object.freeze({ ...emptyWorkspace(), clients: Object.freeze([]) as unknown as PracticeWorkspace['clients'], setupDone: Object.freeze([]) as unknown as string[] });
function updateWorkspace(set: (partial: Partial<PracticeState> | ((state: PracticeState) => Partial<PracticeState>)) => void, projectId: string | undefined, update: (workspace: PracticeWorkspace) => PracticeWorkspace): void {
  if (!projectId) { set((state) => update(state)); return; }
  const project = useProjectStore.getState().getProject(projectId);
  if (!project) throw new Error('This business project no longer exists.');
  const current = project.practiceWorkspace ?? emptyWorkspace();
  useProjectStore.getState().updateProject(projectId, { practiceWorkspace: update(current) });
}
