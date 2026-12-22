/**
 * The Windows app's window layout, kept per computer: how wide the sidebar and the inspector are (dragged with the dividers),
 * which chats, artifacts and documents are open as tabs and which one was in front (restored on the next start), recently
 * closed tabs, saved layouts, whether it opens on a chat, and whether the Tools list is unfolded. The rules are pure
 * (workspaceTabs.ts, savedLayouts.ts) so they are tested without a store. Folding the sidebar and opening the inspector are
 * shell choices shared with tablets (src/design/shellPrefs.ts); applying a saved layout sets both.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useShellPrefs } from '../design/shellPrefs';
import { unsavedItems } from '../shell/unsavedChanges';
import { addTab, migrateTabs, moveTab, rememberClosed, removeTab, tabKey, MAX_TABS, type WorkspaceTab } from './workspaceTabs';
import { clampInspector, findLayout, withLayout, withoutLayout, INSPECTOR_DEFAULT, type SavedLayout } from './savedLayouts';

export { MAX_TABS };
export const SIDEBAR_DEFAULT = 240;
export const SIDEBAR_MIN = 180;
export const SIDEBAR_MAX = 480;

/** The side-by-side pane: wide enough for a document or a tool, never wider than most screens allow beside another. */
export const SPLIT_MIN = 320;
export const SPLIT_DEFAULT = 520;
export const SPLIT_MAX = 1200;
export const clampSplit = (width: number): number =>
  (Number.isFinite(width) ? Math.round(Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, width))) : SPLIT_DEFAULT);

export const clampSidebar = (width: number): number =>
  (Number.isFinite(width) ? Math.round(Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, width))) : SIDEBAR_DEFAULT);

/** Whether closing this tab would lose unsaved work. A tool's state lives in the widget store, so its tab never does. */
export const holdsUnsaved = (key: string): boolean => !key.startsWith('widget:') && unsavedItems((id) => id === key).length > 0;

interface DesktopLayout {
  sidebarWidth: number;
  inspectorWidth: number;
  tabs: WorkspaceTab[];
  /** The tab in front when the window last showed one; reopened on the next start. */
  activeTabKey: string | null;
  closedTabs: WorkspaceTab[];
  layouts: SavedLayout[];
  /** Reopen the tabs and the tab in front from last time (on unless turned off). */
  restoreSession: boolean;
  /** "Open on a new chat": the app starts on a new chat instead of Home (off unless turned on). */
  chatFirst: boolean;
  /** What shows beside the main tab, side by side (a document beside a sheet, a tool beside the assistant), or null. Never a chat: there is one chat screen. */
  split: WorkspaceTab | null;
  /** The tab key of the work moved beside the assistant by Ctrl+J, so pressing it again puts that work back. Not saved. */
  assistantFor: string | null;
  /** The side-by-side pane's width. */
  splitWidth: number;
  /** Whether the Tools list in the sidebar is unfolded. */
  toolsOpen: boolean;
  setSidebarWidth: (w: number) => void;
  setInspectorWidth: (w: number) => void;
  openTab: (tab: WorkspaceTab) => void;
  setActiveTab: (key: string | null) => void;
  /** Closes a tab and returns the tab to show next (null when none is left or the closed tab was not in front). */
  closeTab: (key: string) => WorkspaceTab | null;
  closeOtherTabs: (key: string) => void;
  closeTabsToRight: (key: string) => void;
  moveTab: (key: string, to: number) => void;
  setTabs: (tabs: WorkspaceTab[]) => void;
  /** Takes the most recently closed tab off the list and returns it (the caller opens it). */
  popClosedTab: () => WorkspaceTab | null;
  saveLayout: (name: string) => void;
  applyLayout: (name: string) => boolean;
  deleteLayout: (name: string) => void;
  setRestoreSession: (on: boolean) => void;
  setChatFirst: (on: boolean) => void;
  setToolsOpen: (open: boolean) => void;
  setSplit: (tab: WorkspaceTab | null) => void;
  setAssistantFor: (key: string | null) => void;
  setSplitWidth: (w: number) => void;
}

type Persisted = Partial<Omit<DesktopLayout, 'tabs' | 'closedTabs' | 'split' | 'assistantFor'>> & { tabs?: unknown; closedTabs?: unknown; split?: unknown };

/** Version 1 kept chat ids as plain strings and had no inspector, active tab or layouts. */
export function migrateDesktopLayout(persisted: unknown, version = 1): Partial<DesktopLayout> {
  const p = (persisted && typeof persisted === 'object' ? persisted : {}) as Persisted;
  const tabs = migrateTabs(p.tabs);
  const active = typeof p.activeTabKey === 'string' && tabs.some((t) => tabKey(t) === p.activeTabKey) ? p.activeTabKey : null;
  return {
    ...p,
    tabs,
    activeTabKey: active,
    closedTabs: migrateTabs(p.closedTabs),
    layouts: Array.isArray(p.layouts) ? p.layouts.filter((l) => l && typeof l.name === 'string') : [],
    inspectorWidth: clampInspector(p.inspectorWidth ?? INSPECTOR_DEFAULT),
    sidebarWidth: clampSidebar(p.sidebarWidth ?? SIDEBAR_DEFAULT),
    // Version 1 turned "open on a chat" on for everyone; Atlantis opens on Home unless the person turns it on again.
    chatFirst: version < 2 ? false : p.chatFirst === true,
    split: migrateTabs(p.split ? [p.split] : []).find((t) => t.kind !== 'chat') ?? null,
    splitWidth: clampSplit(p.splitWidth ?? SPLIT_DEFAULT),
  } as Partial<DesktopLayout>;
}

export const useDesktopLayout = create<DesktopLayout>()(persist((set, get) => ({
  sidebarWidth: SIDEBAR_DEFAULT,
  inspectorWidth: INSPECTOR_DEFAULT,
  tabs: [],
  activeTabKey: null,
  closedTabs: [],
  layouts: [],
  restoreSession: true,
  chatFirst: false,
  toolsOpen: false,
  split: null,
  assistantFor: null,
  splitWidth: SPLIT_DEFAULT,
  setSidebarWidth: (w) => set({ sidebarWidth: clampSidebar(w) }),
  setInspectorWidth: (w) => set({ inspectorWidth: clampInspector(w) }),
  // The tab limit never closes the tab in front or one with unsaved work.
  openTab: (tab) => set((s) => ({ tabs: addTab(s.tabs, tab, (k) => k === s.activeTabKey || holdsUnsaved(k)), activeTabKey: tabKey(tab) })),
  setActiveTab: (key) => set({ activeTabKey: key }),
  closeTab: (key) => {
    const s = get();
    const r = removeTab(s.tabs, key, s.activeTabKey);
    const switched = s.activeTabKey === key;
    set({
      tabs: r.tabs,
      activeTabKey: switched ? (r.next ? tabKey(r.next) : null) : s.activeTabKey,
      closedTabs: r.closed ? rememberClosed(s.closedTabs, r.closed) : s.closedTabs,
    });
    return switched ? r.next : null;
  },
  closeOtherTabs: (key) => set((s) => ({
    tabs: s.tabs.filter((t) => tabKey(t) === key),
    closedTabs: s.tabs.filter((t) => tabKey(t) !== key).reduce(rememberClosed, s.closedTabs),
    activeTabKey: key,
  })),
  closeTabsToRight: (key) => set((s) => {
    const i = s.tabs.findIndex((t) => tabKey(t) === key);
    if (i < 0) return {};
    const kept = s.tabs.slice(0, i + 1);
    return {
      tabs: kept,
      closedTabs: s.tabs.slice(i + 1).reduce(rememberClosed, s.closedTabs),
      activeTabKey: kept.some((t) => tabKey(t) === s.activeTabKey) ? s.activeTabKey : key,
    };
  }),
  moveTab: (key, to) => set((s) => ({ tabs: moveTab(s.tabs, key, to) })),
  setTabs: (tabs) => set((s) => {
    const kept = tabs.slice(-MAX_TABS);
    return {
      tabs: kept,
      activeTabKey: kept.some((t) => tabKey(t) === s.activeTabKey) ? s.activeTabKey : null,
    };
  }),
  popClosedTab: () => {
    const [first, ...rest] = get().closedTabs;
    if (!first) return null;
    set({ closedTabs: rest });
    return first;
  },
  saveLayout: (name) => {
    const prefs = useShellPrefs.getState();
    const s = get();
    set({ layouts: withLayout(s.layouts, name, {
      sidebarWidth: s.sidebarWidth, sidebarCollapsed: prefs.sidebarCollapsed, inspectorOpen: prefs.inspectorOpen, inspectorWidth: s.inspectorWidth,
    }) });
  },
  applyLayout: (name) => {
    const layout = findLayout(get().layouts, name);
    if (!layout) return false;
    set({ sidebarWidth: clampSidebar(layout.sidebarWidth), inspectorWidth: clampInspector(layout.inspectorWidth) });
    useShellPrefs.getState().setSidebarCollapsed(layout.sidebarCollapsed);
    useShellPrefs.getState().setInspectorOpen(layout.inspectorOpen);
    return true;
  },
  deleteLayout: (name) => set((s) => ({ layouts: withoutLayout(s.layouts, name) })),
  setRestoreSession: (on) => set({ restoreSession: on }),
  setChatFirst: (on) => set({ chatFirst: on }),
  setToolsOpen: (open) => set({ toolsOpen: open }),
  setSplit: (tab) => set({ split: tab?.kind === 'chat' ? null : tab }),
  setAssistantFor: (key) => set({ assistantFor: key }),
  setSplitWidth: (w) => set({ splitWidth: clampSplit(w) }),
}), {
  name: 'atlas-desktop-layout',
  version: 2,
  storage: createJSONStorage(() => AsyncStorage),
  migrate: (persisted, version) => migrateDesktopLayout(persisted, version) as DesktopLayout,
  partialize: (s) => ({
    sidebarWidth: s.sidebarWidth, inspectorWidth: s.inspectorWidth, tabs: s.tabs, activeTabKey: s.activeTabKey, closedTabs: s.closedTabs,
    layouts: s.layouts, restoreSession: s.restoreSession, chatFirst: s.chatFirst, toolsOpen: s.toolsOpen,
    split: s.split, splitWidth: s.splitWidth,
  }),
}));
