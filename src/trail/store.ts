import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { addFix, type TrailPoint } from './geometry';

export interface Trail {
  id: string; name: string; startedAt: number; endedAt?: number; points: TrailPoint[];
  /** The journal page written for this trail, kept so it is not written twice. */
  page?: string;
}

interface TrailState {
  trails: Trail[];
  /** The trail being recorded now, if any. */
  activeId: string | null;
  start: (name: string, now?: number) => string;
  fix: (f: { lat: number; lon: number; accuracy: number; altitude: number; time: number }) => void;
  stop: (now?: number) => void;
  syncNative: (snapshot: { id: string; startedAt: number; points: TrailPoint[]; endedAt?: number }) => void;
  /** Ends a recording left running when Atlas closed (no new point for an hour), dated at its last point, so a later position does not draw a line across the gap. */
  settleStale: (now?: number) => void;
  setPage: (id: string, page: string) => void;
  remove: (id: string) => void;
}

const MAX_TRAILS = 40;

export const useTrails = create<TrailState>()(persist((set) => ({
  trails: [], activeId: null,
  start: (name, now = Date.now()) => {
    const id = `${now.toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    const d = new Date(now);
    const title = name.trim().slice(0, 40) || `Walk on ${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    set((s) => ({ trails: [{ id, name: title, startedAt: now, points: [] } as Trail, ...s.trails].slice(0, MAX_TRAILS), activeId: id }));
    return id;
  },
  fix: (f) => set((s) => {
    if (!s.activeId) return s;
    return { trails: s.trails.map((t) => (t.id === s.activeId ? { ...t, points: addFix(t.points, f) } : t)) };
  }),
  syncNative: (snapshot) => set((s) => {
    const trail = s.trails.find((t) => t.id === snapshot.id);
    if (!trail) return {trails: [{...snapshot, name: 'Recovered walk'}, ...s.trails].slice(0, MAX_TRAILS), activeId: snapshot.endedAt === undefined ? snapshot.id : s.activeId};
    const last = trail.points[trail.points.length - 1];
    const next = snapshot.points[snapshot.points.length - 1];
    if (!snapshot.endedAt && trail.points.length === snapshot.points.length && last?.t === next?.t) return s;
    return { activeId: snapshot.endedAt === undefined ? snapshot.id : s.activeId === snapshot.id ? null : s.activeId,
      trails: s.trails.map(t => t.id === snapshot.id ? {...t, points: snapshot.points, endedAt: snapshot.endedAt} : t) };
  }),
  stop: (now = Date.now()) => set((s) => ({ activeId: null, trails: s.trails.map((t) => (t.id === s.activeId ? { ...t, endedAt: now } : t)) })),
  settleStale: (now = Date.now()) => set((s) => {
    const t = s.trails.find((x) => x.id === s.activeId);
    if (!t) return s;
    const last = t.points.length ? t.points[t.points.length - 1].t : t.startedAt;
    return now - last < 3_600_000 ? s : { activeId: null, trails: s.trails.map((x) => (x.id === t.id ? { ...x, endedAt: last } : x)) };
  }),
  setPage: (id, page) => set((s) => ({ trails: s.trails.map((t) => (t.id === id ? { ...t, page } : t)) })),
  remove: (id) => set((s) => ({ trails: s.trails.filter((t) => t.id !== id), activeId: s.activeId === id ? null : s.activeId })),
}), { name: 'atlas-trails', version: 1, storage: createJSONStorage(() => AsyncStorage), partialize: (s) => ({ trails: s.trails, activeId: s.activeId }) }));
