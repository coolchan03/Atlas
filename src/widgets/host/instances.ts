/**
 * Widget instances and their state, shared by every presentation. Saved per device, so a pinned widget, an open tab or a
 * half-finished calculation comes back after a restart, a fold, a rotation or a project switch. Also the Tools library's
 * favorites and recently used list.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getWidget } from './registry';
import type { WidgetInstance } from './types';

const RECENT_MAX = 12;
let seq = 0;
const newId = (widgetId: string) => `${widgetId}-${Date.now().toString(36)}-${(seq++).toString(36)}`;

interface WidgetInstanceState {
  instances: Record<string, WidgetInstance>;
  favorites: string[];
  recent: string[];
  /** Opens a widget: returns the instance to show. Reuses `instanceId` when given and still there, so nothing is duplicated. */
  open: (widgetId: string, opts?: { instanceId?: string; place?: string; state?: unknown }) => string;
  setState: (instanceId: string, next: unknown, dirty?: boolean) => void;
  markSaved: (instanceId: string) => void;
  setPinned: (instanceId: string, pinned: boolean, place?: string) => void;
  move: (instanceId: string, place: string) => void;
  setCollapsed: (instanceId: string, collapsed: boolean) => void;
  /** Removes an instance. Callers ask first when it is dirty (see unsavedChanges.confirmDiscard). */
  remove: (instanceId: string) => void;
  toggleFavorite: (widgetId: string) => void;
}

export const useWidgetInstances = create<WidgetInstanceState>()(persist((set, get) => ({
  instances: {},
  favorites: [],
  recent: [],
  open: (widgetId, opts = {}) => {
    const def = getWidget(widgetId);
    if (!def) throw new Error(`No widget named ${widgetId}`);
    const existing = opts.instanceId ? get().instances[opts.instanceId] : undefined;
    const now = Date.now();
    const recent = [widgetId, ...get().recent.filter((id) => id !== widgetId)].slice(0, RECENT_MAX);
    if (existing) {
      set({ recent, instances: { ...get().instances, [existing.id]: { ...existing, openedAt: now } } });
      return existing.id;
    }
    const base = def.initialState();
    const state = opts.state && typeof base === 'object' && base ? { ...(base as object), ...(opts.state as object) } : opts.state ?? base;
    const inst: WidgetInstance = { id: opts.instanceId ?? newId(widgetId), widgetId, state, dirty: false, pinned: false, place: opts.place, collapsed: false, openedAt: now, updatedAt: now };
    set({ recent, instances: { ...get().instances, [inst.id]: inst } });
    return inst.id;
  },
  setState: (instanceId, next, dirty) => {
    const inst = get().instances[instanceId];
    if (!inst) return;
    set({ instances: { ...get().instances, [instanceId]: { ...inst, state: next, dirty: dirty ?? inst.dirty, updatedAt: Date.now() } } });
  },
  markSaved: (instanceId) => {
    const inst = get().instances[instanceId];
    if (inst?.dirty) set({ instances: { ...get().instances, [instanceId]: { ...inst, dirty: false } } });
  },
  setPinned: (instanceId, pinned, place) => {
    const inst = get().instances[instanceId];
    if (inst) set({ instances: { ...get().instances, [instanceId]: { ...inst, pinned, place: place ?? inst.place } } });
  },
  move: (instanceId, place) => {
    const inst = get().instances[instanceId];
    if (inst) set({ instances: { ...get().instances, [instanceId]: { ...inst, place } } });
  },
  setCollapsed: (instanceId, collapsed) => {
    const inst = get().instances[instanceId];
    if (inst) set({ instances: { ...get().instances, [instanceId]: { ...inst, collapsed } } });
  },
  remove: (instanceId) => {
    const { [instanceId]: _gone, ...rest } = get().instances;
    set({ instances: rest });
  },
  toggleFavorite: (widgetId) => {
    const favs = get().favorites;
    set({ favorites: favs.includes(widgetId) ? favs.filter((id) => id !== widgetId) : [...favs, widgetId] });
  },
}), { name: 'atlantis-widget-instances', version: 1, storage: createJSONStorage(() => AsyncStorage) }));

/** Pinned instances for a place ('home', 'project:<id>'), newest first. */
export const pinnedIn = (instances: Record<string, WidgetInstance>, place: string): WidgetInstance[] =>
  Object.values(instances).filter((i) => i.pinned && i.place === place).sort((a, b) => b.updatedAt - a.updatedAt);

/** Every instance placed somewhere (pinned or not), such as the widgets an agent opened in one chat. */
export const placedIn = (instances: Record<string, WidgetInstance>, place: string): WidgetInstance[] =>
  Object.values(instances).filter((i) => i.place === place).sort((a, b) => a.openedAt - b.openedAt);
