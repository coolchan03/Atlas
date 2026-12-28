/**
 * What the Windows app's tab strip, menus and shortcuts do with tabs: show one, close one and move to its neighbour, step to
 * the next or previous, reopen the last closed. Every caller goes through here, so a tab opens the same way from the sidebar,
 * the menu, a shortcut, a right-click or a drag.
 */
import { go, goTab } from '../shell/destinations';
import { confirmDiscard } from '../shell/unsavedChanges';
import { forgetDraft } from '../writing/documentDrafts';
import { navigationRef } from '../utils/navigationRef';
import { useWidgetInstances } from '../widgets/host';
import { useDesktopLayout } from './desktopLayout';
import { useChatStore } from '../stores/chatStore';
import { canReopenTab, routeForTab, stepTab, tabForRoute, tabKey, type WorkspaceTab } from './workspaceTabs';

export function showTab(tab: WorkspaceTab): void {
  useDesktopLayout.getState().openTab(tab);
  const route = routeForTab(tab);
  go(route.name, route.params);
}

/**
 * Closes a tab. When it was in front, the neighbour comes forward; with no tab left the window goes Home. An editor that reported
 * unsaved work under the tab's key (such as `document:<project>/<doc>`) is asked about first. A tool's state stays in the widget
 * store, so closing its tab loses nothing and Reopen closed tab brings it back as it was.
 */
export function closeTab(key: string): void {
  const { tabs } = useDesktopLayout.getState();
  if (!tabs.some((t) => tabKey(t) === key)) return;
  closeAsking([key], 'Close the tab', () => {
    const wasActive = useDesktopLayout.getState().activeTabKey === key;
    const next = useDesktopLayout.getState().closeTab(key);
    if (!wasActive) return;
    if (next) showTab(next);
    else goTab('HomeTab');
  });
}

/**
 * Asks once about any unsaved work in the tabs about to close, then closes them and forgets their drafts. A tool's tab is left out
 * of the question: its state stays in the widget store, so Reopen closed tab brings it back as it was.
 */
function closeAsking(keys: string[], action: string, close: () => void): void {
  const closing = keys.filter((k) => !k.startsWith('widget:'));
  confirmDiscard({ filter: (id) => closing.includes(id), action, proceed: () => { closing.forEach(forgetDraft); close(); } });
}

export function closeOtherTabs(tab: WorkspaceTab): void {
  const key = tabKey(tab);
  const others = useDesktopLayout.getState().tabs.map(tabKey).filter((k) => k !== key);
  closeAsking(others, 'Close the other tabs', () => { useDesktopLayout.getState().closeOtherTabs(key); showTab(tab); });
}

export function closeTabsToRight(key: string): void {
  const keys = useDesktopLayout.getState().tabs.map(tabKey);
  const at = keys.indexOf(key);
  if (at < 0) return;
  closeAsking(keys.slice(at + 1), 'Close the tabs to the right', () => useDesktopLayout.getState().closeTabsToRight(key));
}

/** The tab in front, from the screen itself (a new chat has no tab), or null. */
function frontTab(): WorkspaceTab | null {
  const route = navigationRef.isReady() ? navigationRef.getCurrentRoute() : undefined;
  if (route?.name === 'Chat') return null;
  return tabForRoute(route) ?? null;
}

const frontIsChat = (): boolean => navigationRef.isReady() && navigationRef.getCurrentRoute()?.name === 'Chat';

/**
 * Shows a tab beside the one in front (side by side). There is one chat screen, so a chat always comes to the front and the work
 * that was in front moves beside it. Opening the tab in front beside itself does nothing.
 */
export function openBeside(tab: WorkspaceTab): void {
  if (useDesktopLayout.getState().activeTabKey === tabKey(tab)) return;
  if (tab.kind !== 'chat') { useDesktopLayout.getState().setSplit(tab); return; }
  const front = frontTab();
  if (front) useDesktopLayout.getState().setSplit(front);
  showTab(tab);
}

export function closeBeside(): void {
  const split = useDesktopLayout.getState().split;
  if (!split) return;
  // The page beside is the only one showing it, so its unsaved work is asked about, as when its tab closes.
  confirmDiscard({ filter: (id) => id === tabKey(split) && !id.startsWith('widget:'), action: 'Close it', proceed: () => {
    useDesktopLayout.getState().setSplit(null);
    useDesktopLayout.getState().setAssistantFor(null);
  } });
}

/** Swaps the pane beside with the tab in front. A chat in front stays there, because the pane cannot hold one. */
export function swapBeside(): void {
  const { split } = useDesktopLayout.getState();
  const front = frontTab();
  if (!split || !front) return;
  useDesktopLayout.getState().setSplit(front);
  useDesktopLayout.getState().setAssistantFor(null);
  showTab(split);
}

const MAX_SELECTION = 2000;

type Field = { tagName?: string; type?: string; value?: unknown; selectionStart?: number | null; selectionEnd?: number | null };
const TEXT_INPUTS = new Set(['text', 'search', 'url', 'email', '']);

/** The text selected inside the focused text box or text area, which the page selection does not include. */
function fieldSelection(): string {
  const el = (globalThis as { document?: { activeElement?: Field | null } }).document?.activeElement;
  if (!el || typeof el.value !== 'string') return '';
  const tag = el.tagName?.toUpperCase();
  if (tag !== 'TEXTAREA' && !(tag === 'INPUT' && TEXT_INPUTS.has((el.type ?? '').toLowerCase()))) return '';
  const start = el.selectionStart ?? 0;
  const end = el.selectionEnd ?? 0;
  return end > start ? el.value.slice(start, end) : '';
}

/**
 * The text selected in the focused text box, or else on the page (the Windows app and the web). Capped, so only a selection
 * ever goes to the model. A password box is never read.
 */
export function selectedText(): string {
  const field = fieldSelection();
  const sel = field ? null : (globalThis as { getSelection?: () => { toString: () => string } | null }).getSelection?.();
  return (field || sel?.toString() || '').trim().slice(0, MAX_SELECTION);
}

/** The project the thing in front belongs to: a project document, a project page, or a tool placed in a project. */
function projectInFront(): string | undefined {
  const route = navigationRef.isReady() ? navigationRef.getCurrentRoute() : undefined;
  const params = (route?.params ?? {}) as { projectId?: unknown; instanceId?: unknown };
  if (typeof params.projectId === 'string') return params.projectId;
  const place = typeof params.instanceId === 'string' ? useWidgetInstances.getState().instances[params.instanceId]?.place : undefined;
  return place?.startsWith('project:') ? place.slice('project:'.length) : undefined;
}

/**
 * The assistant beside your work (addendum part 11). The tool, document or file in front moves to the pane beside, unchanged, and
 * the app's one chat screen comes to the front on a new chat in its project when it has one. The same chat screen is reused, so
 * the chat you had and its queued messages carry on as before; a second chat screen would take the message queue over. Text you
 * selected is put in the message box, quoted, for you to send or change; nothing else from the page is sent. Pressing it again
 * puts the work back in front and closes the pane, so closing the assistant never closes the tool. With a chat already in
 * front, that chat is the assistant.
 */
export function toggleAssistant(): void {
  const { split, assistantFor } = useDesktopLayout.getState();
  if (split && assistantFor === tabKey(split)) {
    useDesktopLayout.getState().setAssistantFor(null);
    useDesktopLayout.getState().setSplit(null);
    showTab(split);
    return;
  }
  if (frontIsChat()) return;
  const front = frontTab();
  const quote = selectedText();
  const projectId = projectInFront();
  const starter = quote ? `About this part${front?.title ? ` of ${front.title}` : ''}:\n\n${quote.split('\n').map((l) => `> ${l}`).join('\n')}\n\n` : undefined;
  if (front) {
    useDesktopLayout.getState().setSplit(front);
    useDesktopLayout.getState().setAssistantFor(tabKey(front));
  }
  go('Chat', { ...(projectId ? { projectId } : {}), ...(starter ? { starter } : {}) });
}

export function closeActiveTab(): void {
  const key = useDesktopLayout.getState().activeTabKey;
  if (key) closeTab(key);
}

export function cycleTab(step: 1 | -1): void {
  const { tabs, activeTabKey } = useDesktopLayout.getState();
  const next = stepTab(tabs, activeTabKey, step);
  if (next) showTab(next);
}

export function reopenClosedTab(): void {
  // Skip closed tabs that are private, locked or deleted; the next older valid tab can still reopen.
  for (let i = 0; i < 10; i += 1) {
    const tab = useDesktopLayout.getState().popClosedTab();
    if (!tab) return;
    if (!canReopenTab(tab, useChatStore.getState().conversations)) continue;
    showTab(tab);
    return;
  }
}

/** Ctrl+1 to Ctrl+9 in a browser go to a tab; here Ctrl+Alt+1 to 9 do, and 9 is always the last tab. */
export function showTabAt(index: number): void {
  const { tabs } = useDesktopLayout.getState();
  const tab = index >= 8 ? tabs[tabs.length - 1] : tabs[index];
  if (tab) showTab(tab);
}
