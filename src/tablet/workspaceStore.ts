/**
 * What the tablet panes show, kept outside the screens so a pane hidden by a smaller window (folding, rotating, resizing)
 * gets its selection back when the window grows again (docs/design/ATLANTIS_DESIGN_SYSTEM.md, "Keeping state").
 *
 * - chat: the chat open beside the chat list.
 * - besides: per pane host (the chat list, a chat, a document, a tool), what is open next to it (spec part 11, addendum
 *   part 4): a preview, an artifact, a document, a calculator, the data grid, the assistant chat...
 *
 * openBeside() is what a widget, a tool or an artifact calls instead of navigating: when the screen in front can show it
 * next to itself it goes there, otherwise it opens full screen exactly as before (phones, narrow windows).
 */
import { create } from 'zustand';
import { setWorkspacePresenter } from '../widgets/host/presenter';
import { getWidget } from '../widgets/host/registry';
import type { WidgetInstance } from '../widgets/host/types';

export interface PaneRoute { conversationId?: string; privateChat?: boolean }

/** Screens that can open beside another. Each is the existing full-screen screen, given the route it would have had. */
export type BesideScreen =
  | 'CodePreview' | 'Artifacts' | 'DocumentPreview' | 'ProjectDocuments'
  | 'Chat' | 'FieldCalc' | 'CodeSandbox' | 'Database' | 'TaskCenter'
  /** A shared-host widget instance (params.instanceId): the same instance as the inline card, so nothing is copied. */
  | 'Widget';
export interface BesideContent { screen: BesideScreen; params?: object; title: string }

interface WorkspaceState {
  chat: PaneRoute | null;
  /** What is open beside each host, by host id. */
  besides: Record<string, BesideContent>;
  /** Hosts that can show something beside themselves right now, the one in front last. */
  hosts: string[];
  /** The shell kind each host registered under ('tablet', 'foldable', 'desktop'...). */
  hostKinds: Record<string, string>;
  /** Chat screens mounted right now, by where: the Chat route, the chat list's pane, or a side panel. */
  chatMounts: { route: number; pane: number; beside: number };
  setChat: (chat: PaneRoute | null) => void;
  setBeside: (host: string, content: BesideContent | null) => void;
  registerBesideHost: (host: string, kind?: string) => () => void;
  countChat: (where: 'route' | 'pane' | 'beside') => () => void;
}

export const useWorkspace = create<WorkspaceState>((set, get) => ({
  chat: null,
  besides: {},
  hosts: [],
  hostKinds: {},
  chatMounts: { route: 0, pane: 0, beside: 0 },
  setChat: (chat) => set({ chat }),
  setBeside: (host, content) => {
    const besides = { ...get().besides };
    if (content) besides[host] = content; else delete besides[host];
    set({ besides });
  },
  registerBesideHost: (host, kind = 'tablet') => {
    set({ hosts: [...get().hosts.filter((h) => h !== host), host], hostKinds: { ...get().hostKinds, [host]: kind } });
    syncPresenter();
    return () => {
      const { [host]: _gone, ...kinds } = get().hostKinds;
      set({ hosts: get().hosts.filter((h) => h !== host), hostKinds: kinds });
      syncPresenter();
    };
  },
  countChat: (where) => {
    const bump = (d: number) => set({ chatMounts: { ...get().chatMounts, [where]: Math.max(0, get().chatMounts[where] + d) } });
    bump(1);
    return () => bump(-1);
  },
}));

export const BESIDE_TITLES: Record<BesideScreen, string> = {
  CodePreview: 'Preview', Artifacts: 'Artifacts', DocumentPreview: 'Document', ProjectDocuments: 'Project documents',
  Chat: 'Assistant', FieldCalc: 'Field calculators', CodeSandbox: 'Code sandbox', Database: 'Data', TaskCenter: 'Tasks', Widget: 'Tool',
};

/** Has no full-screen route of its own (only shown beside). */
const PANEL_ONLY = new Set<BesideScreen>(['ProjectDocuments', 'Widget']);

/** The host in front that can show something beside itself, if any. */
export const frontHost = (): string | undefined => { const h = useWorkspace.getState().hosts; return h[h.length - 1]; };

/** True when opening something now would show it beside the screen in front instead of full screen. */
export const canOpenBeside = (): boolean => frontHost() !== undefined;

/** Opens a screen beside the one in front on a wide or unfolded screen, or full screen otherwise. Returns where it went. */
export function openBeside(screen: BesideScreen, params?: object, title?: string): 'beside' | 'fullScreen' | 'none' {
  const host = frontHost();
  if (host) {
    changeBeside(host, { screen, params, title: title ?? BESIDE_TITLES[screen] });
    return 'beside';
  }
  if (PANEL_ONLY.has(screen)) return 'none';
  // Loaded here, not at the top: many screens import this file, and the navigation ref needs the real navigation library.
  try { require('../utils/navigationRef').navigationRef.navigate(screen, params); return 'fullScreen'; } catch { return 'none'; }
}

/** Unsaved-change ids for what is shown beside a host start with this (see useUnsavedInPane). */
export const besideUnsavedPrefix = (host: string): string => `pane:${host}:beside:`;

/**
 * Closes or replaces what is beside a host, asking first when it has unsaved changes ("Keep editing" leaves it open).
 * Pass null to close. Loaded lazily: the unsaved-changes module pulls in the widget host.
 */
export function changeBeside(host: string, next: BesideContent | null, then?: () => void): void {
  const cur = useWorkspace.getState().besides[host];
  const apply = () => { useWorkspace.getState().setBeside(host, next); then?.(); };
  if (!cur || (next && JSON.stringify(cur) === JSON.stringify(next))) { apply(); return; }
  const { confirmDiscard } = require('../shell/unsavedChanges');
  confirmDiscard({ filter: (id: string) => id.startsWith(besideUnsavedPrefix(host)), action: next ? 'Replace it' : 'Close', proceed: apply });
}

/** Closes what is open beside a host (the one in front when none is named). */
export const closeBeside = (host?: string): void => {
  const id = host ?? frontHost();
  if (id) useWorkspace.getState().setBeside(id, null);
};

/** Shows a widget instance beside the screen in front. False when no screen in front can (the host then opens its own screen). */
export function openWidgetBeside(instance: Pick<WidgetInstance, 'id' | 'widgetId'>): boolean {
  const host = frontHost();
  if (!host || !TOUCH_KINDS.has(useWorkspace.getState().hostKinds[host] ?? '')) return false;
  const title = getWidget(instance.widgetId)?.title ?? BESIDE_TITLES.Widget;
  changeBeside(host, { screen: 'Widget', params: { instanceId: instance.id }, title });
  return true;
}

/**
 * While a tablet or unfolded screen can show something beside itself, "Open larger" on a widget card puts the same
 * instance in that side panel; otherwise the widget host opens its own screen. Installed only while a host is there, so
 * a phone or a narrow window keeps the host's default.
 */
let installed = false;
/** Only tablet and foldable layouts install it: the Windows shell has its own presenter (tabs), which must win there. */
const TOUCH_KINDS = new Set(['tablet', 'foldable']);
function syncPresenter(): void {
  const { hosts, hostKinds } = useWorkspace.getState();
  const want = hosts.some((h) => TOUCH_KINDS.has(hostKinds[h] ?? ''));
  if (want === installed) return;
  installed = want;
  setWorkspacePresenter(want ? (instance) => openWidgetBeside(instance) : undefined, 'tablet');
}

/** For tests. */
export const resetWorkspace = (): void => { useWorkspace.setState({ chat: null, besides: {}, hosts: [], hostKinds: {}, chatMounts: { route: 0, pane: 0, beside: 0 } }); syncPresenter(); };
