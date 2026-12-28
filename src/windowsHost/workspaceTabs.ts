/**
 * Tabs across the top of the Windows app's workspace. A tab is a chat, a saved artifact (code, a document, a table), a project
 * document or a tool (a widget instance, such as the calculator); each maps to the screen that already shows it, so a tab is only a way back to a page, never a second copy of it.
 * Pure rules, tested without a store or a window.
 */

export type WorkspaceTabKind = 'chat' | 'artifact' | 'document' | 'widget';

export interface WorkspaceTab {
  kind: WorkspaceTabKind;
  id: string;
  /** Shown on the tab when the item itself has no title to look up (a project document's file name). */
  title?: string;
  /** What the screen needs to reopen the item (a project document's project and row). */
  params?: Record<string, string | number | boolean>;
}

export interface RouteLike { name: string; params?: object }

export const MAX_TABS = 12;
/** A chat tab that has not been started yet (the assistant beside a tool); its screen starts one. */
export const NEW_CHAT = 'new';
export const MAX_CLOSED = 10;

export const tabKey = (tab: Pick<WorkspaceTab, 'kind' | 'id'>): string => `${tab.kind}:${tab.id}`;

/**
 * Opens a tab. One already open keeps its place (its title is refreshed). Past MAX_TABS the oldest tab that `keep` does not hold
 * closes; when every tab is held (each has unsaved work, say), the strip grows past the limit rather than drop one.
 */
export function addTab(tabs: WorkspaceTab[], tab: WorkspaceTab, keep: string | null | ((key: string) => boolean) = null): WorkspaceTab[] {
  const held = (k: string) => (typeof keep === 'function' ? keep(k) : k === keep);
  const key = tabKey(tab);
  const at = tabs.findIndex((t) => tabKey(t) === key);
  if (at >= 0) {
    if (tab.title && tabs[at].title !== tab.title) return tabs.map((t, i) => (i === at ? { ...t, title: tab.title } : t));
    return tabs;
  }
  const next = [...tabs, tab];
  while (next.length > MAX_TABS) {
    const drop = next.findIndex((t) => !held(tabKey(t)) && tabKey(t) !== key);
    if (drop < 0) break;
    next.splice(drop, 1);
  }
  return next;
}

/** The tabs after closing one, and the tab to show next: the neighbour on the right, else on the left, else none. */
export function removeTab(tabs: WorkspaceTab[], key: string, activeKey: string | null): { tabs: WorkspaceTab[]; next: WorkspaceTab | null; closed: WorkspaceTab | null } {
  const i = tabs.findIndex((t) => tabKey(t) === key);
  const active = tabs.find((t) => tabKey(t) === activeKey) ?? null;
  if (i < 0) return { tabs, next: active, closed: null };
  const left = tabs.filter((_, j) => j !== i);
  if (activeKey !== key) return { tabs: left, next: active, closed: tabs[i] };
  return { tabs: left, next: left[i] ?? left[i - 1] ?? null, closed: tabs[i] };
}

/** Moves a tab to another place (drag and drop). Out-of-range places are clamped. */
export function moveTab(tabs: WorkspaceTab[], key: string, to: number): WorkspaceTab[] {
  const from = tabs.findIndex((t) => tabKey(t) === key);
  if (from < 0) return tabs;
  const next = tabs.filter((_, i) => i !== from);
  next.splice(Math.max(0, Math.min(next.length, to)), 0, tabs[from]);
  return next;
}

/** The tab after (or before) the active one, wrapping round; used by Ctrl+Tab and Ctrl+Shift+Tab. */
export function stepTab(tabs: WorkspaceTab[], activeKey: string | null, step: 1 | -1): WorkspaceTab | null {
  if (!tabs.length) return null;
  const i = tabs.findIndex((t) => tabKey(t) === activeKey);
  if (i < 0) return tabs[step > 0 ? 0 : tabs.length - 1];
  return tabs[(i + step + tabs.length) % tabs.length];
}

/** Remembers a closed tab for Reopen closed tab (newest first, without repeats). */
export function rememberClosed(closed: WorkspaceTab[], tab: WorkspaceTab): WorkspaceTab[] {
  return [tab, ...closed.filter((t) => tabKey(t) !== tabKey(tab))].slice(0, MAX_CLOSED);
}

/**
 * Whether a closed tab can be shown again. Private or locked chats and chats deleted since they were closed are skipped, so
 * Reopen never brings back protected content or opens a missing chat.
 */
export function canReopenTab(
  tab: Pick<WorkspaceTab, 'kind' | 'id'>,
  chats: ReadonlyArray<{ id: string; isPrivate?: boolean; pinVerifier?: string; protectedBlob?: string }>,
): boolean {
  if (tab.kind !== 'chat') return true;
  if (tab.id === NEW_CHAT) return true;
  const chat = chats.find((c) => c.id === tab.id);
  return !!chat && !chat.isPrivate && !chat.pinVerifier && !chat.protectedBlob;
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);

/**
 * The tab a screen stands for, or null for screens that are not tabs (Home, Settings and the like). A chat screen without a
 * conversation id is the chat the store has open.
 */
export function tabForRoute(route: RouteLike | undefined, activeConversationId?: string | null): WorkspaceTab | null {
  if (!route) return null;
  const p = (route.params ?? {}) as Record<string, unknown>;
  if (route.name === 'Chat') {
    const id = str(p.conversationId) ?? str(activeConversationId ?? undefined);
    return id ? { kind: 'chat', id } : null;
  }
  if (route.name === 'Artifacts') {
    const id = str(p.artifactId);
    return id ? { kind: 'artifact', id } : null;
  }
  if (route.name === 'Widget') {
    const id = str(p.instanceId);
    return id ? { kind: 'widget', id } : null;
  }
  if (route.name === 'ProjectDocument') {
    const projectId = str(p.projectId);
    if (!projectId || typeof p.docId !== 'number') return null;
    const name = str(p.name);
    return { kind: 'document', id: `${projectId}/${p.docId}`, title: name, params: { projectId, docId: p.docId, ...(name ? { name } : {}), ...(p.readOnly === true ? { readOnly: true } : {}) } };
  }
  return null;
}

/** The screen that shows a tab. */
export function routeForTab(tab: WorkspaceTab): { name: string; params: object } {
  if (tab.kind === 'chat') return { name: 'Chat', params: tab.id === NEW_CHAT ? { ...(tab.params ?? {}) } : { conversationId: tab.id } };
  if (tab.kind === 'artifact') return { name: 'Artifacts', params: { artifactId: tab.id } };
  if (tab.kind === 'widget') return { name: 'Widget', params: { instanceId: tab.id } };
  return { name: 'ProjectDocument', params: { ...(tab.params ?? {}) } };
}

const KINDS: WorkspaceTabKind[] = ['chat', 'artifact', 'document', 'widget'];

/** Saved tabs from any earlier version: version 1 kept chat ids as plain strings. Anything malformed is dropped. */
export function migrateTabs(raw: unknown): WorkspaceTab[] {
  if (!Array.isArray(raw)) return [];
  const out: WorkspaceTab[] = [];
  for (const t of raw) {
    if (typeof t === 'string' && t) out.push({ kind: 'chat', id: t });
    else if (t && typeof t === 'object' && KINDS.includes((t as WorkspaceTab).kind) && str((t as WorkspaceTab).id)) {
      const { kind, id, title, params } = t as WorkspaceTab;
      out.push({ kind, id, ...(str(title) ? { title } : {}), ...(params && typeof params === 'object' ? { params } : {}) });
    }
  }
  return out.slice(-MAX_TABS);
}
