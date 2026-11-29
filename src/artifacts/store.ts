/**
 * Common storage for everything the AI makes that the person keeps: tools it wrote, and (as those features arrive) documents, sheets,
 * slides, mini-apps and reports. One store gives every kind the same abilities: a title, an optional project, favorites, recent items,
 * search, rename, duplicate, delete, a switch to turn an item off, and a short history of earlier versions to go back to. What each kind
 * puts in `data` is its own business (a JSON string); this store never reads it. Saved on the phone and included in backups.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

type ArtifactKind = 'tool' | 'document' | 'sheet' | 'slides' | 'app' | 'report' | 'dataset' | 'graph' | 'transcript' | 'other';
interface ArtifactVersion { at: number; data: string; note?: string }
export interface Artifact {
  id: string; kind: ArtifactKind; title: string; data: string; projectId?: string;
  favorite?: boolean; disabled?: boolean; createdAt: number; updatedAt: number; openedAt?: number; versions: ArtifactVersion[];
}

const KEEP_VERSIONS = 10;
const MAX_ITEMS = 500;
const newId = (): string => `art-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

interface NewArtifact { kind: ArtifactKind; title: string; data: string; projectId?: string }
interface ArtifactQuery { kind?: ArtifactKind; projectId?: string; text?: string; includeDisabled?: boolean }

interface State {
  artifacts: Artifact[];
  create: (input: NewArtifact) => Artifact;
  /** Changes the data (the old data becomes a version) and/or the title. */
  update: (id: string, change: { data?: string; title?: string; note?: string }) => Artifact | undefined;
  duplicate: (id: string) => Artifact | undefined;
  remove: (id: string) => void;
  setFavorite: (id: string, on: boolean) => void;
  setDisabled: (id: string, off: boolean) => void;
  open: (id: string) => void;
  /** Goes back to an earlier version (the current one is kept as a version, so this can be undone). */
  restore: (id: string, versionIndex: number) => Artifact | undefined;
  get: (id: string) => Artifact | undefined;
  find: (query?: ArtifactQuery) => Artifact[];
  recent: (count?: number) => Artifact[];
}

export const useArtifacts = create<State>()(persist((set, get) => {
  const change = (id: string, fn: (a: Artifact) => Artifact): Artifact | undefined => {
    let out: Artifact | undefined;
    set((s) => ({ artifacts: s.artifacts.map((a) => { if (a.id !== id) return a; out = fn(a); return out; }) }));
    return out;
  };
  return {
    artifacts: [],
    create: (input) => {
      const now = Date.now();
      const a: Artifact = { id: newId(), ...input, createdAt: now, updatedAt: now, versions: [] };
      set((s) => ({ artifacts: [a, ...s.artifacts].slice(0, MAX_ITEMS) }));
      return a;
    },
    update: (id, c) => change(id, (a) => {
      const dataChanged = c.data !== undefined && c.data !== a.data;
      return { ...a, title: c.title ?? a.title, data: c.data ?? a.data, updatedAt: Date.now(), versions: dataChanged ? [{ at: a.updatedAt, data: a.data, note: c.note }, ...a.versions].slice(0, KEEP_VERSIONS) : a.versions };
    }),
    duplicate: (id) => {
      const a = get().artifacts.find((x) => x.id === id);
      return a ? get().create({ kind: a.kind, title: `${a.title} (copy)`, data: a.data, projectId: a.projectId }) : undefined;
    },
    remove: (id) => set((s) => ({ artifacts: s.artifacts.filter((a) => a.id !== id) })),
    setFavorite: (id, on) => { change(id, (a) => ({ ...a, favorite: on })); },
    setDisabled: (id, off) => { change(id, (a) => ({ ...a, disabled: off })); },
    open: (id) => { change(id, (a) => ({ ...a, openedAt: Date.now() })); },
    restore: (id, index) => change(id, (a) => {
      const v = a.versions[index];
      return v ? { ...a, data: v.data, updatedAt: Date.now(), versions: [{ at: a.updatedAt, data: a.data, note: 'before going back' }, ...a.versions.filter((_x, i) => i !== index)].slice(0, KEEP_VERSIONS) } : a;
    }),
    get: (id) => get().artifacts.find((a) => a.id === id),
    find: (q = {}) => {
      const words = (q.text ?? '').toLowerCase().split(/\s+/).filter(Boolean);
      return get().artifacts.filter((a) => (!q.kind || a.kind === q.kind) && (!q.projectId || a.projectId === q.projectId) && (q.includeDisabled || !a.disabled)
        && words.every((w) => a.title.toLowerCase().includes(w)));
    },
    recent: (count = 10) => get().artifacts.filter((a) => a.openedAt).sort((a, b) => (b.openedAt ?? 0) - (a.openedAt ?? 0)).slice(0, count),
  };
}, { name: 'atlas-artifacts', storage: createJSONStorage(() => AsyncStorage), partialize: (s) => ({ artifacts: s.artifacts }) }));
