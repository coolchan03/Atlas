/**
 * The Windows app's window layout, kept per computer: how wide the chat list is (dragged with the divider) and which chats
 * are open as tabs across the top, whether it opens chat first, and whether the Tools list is unfolded. Helpers are pure so the rules are tested without a store.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const SIDEBAR_DEFAULT = 240;
export const SIDEBAR_MIN = 180;
export const SIDEBAR_MAX = 480;
export const MAX_TABS = 8;

export const clampSidebar = (width: number): number =>
  (Number.isFinite(width) ? Math.round(Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, width))) : SIDEBAR_DEFAULT);

/** Opens a chat as a tab. A chat already open keeps its place; past MAX_TABS the oldest tab that is not active closes. */
export function withTab(tabs: string[], id: string): string[] {
  if (tabs.includes(id)) return tabs;
  const next = [...tabs, id];
  return next.length > MAX_TABS ? next.slice(next.length - MAX_TABS) : next;
}

/** The tabs after closing one, and the chat to show next (the neighbour on the right, else on the left). */
export function withoutTab(tabs: string[], id: string, active: string | null): { tabs: string[]; next: string | null } {
  const i = tabs.indexOf(id);
  if (i < 0) return { tabs, next: active };
  const left = tabs.filter((t) => t !== id);
  if (active !== id) return { tabs: left, next: active };
  return { tabs: left, next: left[i] ?? left[i - 1] ?? null };
}

interface DesktopLayout {
  sidebarWidth: number;
  tabs: string[];
  setSidebarWidth: (w: number) => void;
  openTab: (id: string) => void;
  setTabs: (tabs: string[]) => void;
  /** Chat first: a wide window opens on a chat and the chat list is the one navigation (on unless turned off). */
  chatFirst: boolean;
  /** Whether the Tools list in the chat list is unfolded. */
  toolsOpen: boolean;
  setChatFirst: (on: boolean) => void;
  setToolsOpen: (open: boolean) => void;
}

export const useDesktopLayout = create<DesktopLayout>()(persist((set) => ({
  sidebarWidth: SIDEBAR_DEFAULT,
  tabs: [],
  setSidebarWidth: (w) => set({ sidebarWidth: clampSidebar(w) }),
  openTab: (id) => set((s) => ({ tabs: withTab(s.tabs, id) })),
  setTabs: (tabs) => set({ tabs: tabs.slice(-MAX_TABS) }),
  chatFirst: true,
  toolsOpen: false,
  setChatFirst: (on) => set({ chatFirst: on }),
  setToolsOpen: (open) => set({ toolsOpen: open }),
}), { name: 'atlas-desktop-layout', version: 1, storage: createJSONStorage(() => AsyncStorage) }));
