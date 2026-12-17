/**
 * What the Windows app's tab strip, menus and shortcuts do with tabs: show one, close one and move to its neighbour, step to
 * the next or previous, reopen the last closed. Every caller goes through here, so a tab opens the same way from the sidebar,
 * the menu, a shortcut, a right-click or a drag.
 */
import { go, goTab } from '../shell/destinations';
import { confirmDiscard } from '../shell/unsavedChanges';
import { navigationRef } from '../utils/navigationRef';
import { useWidgetInstances } from '../widgets/host';
import { useDesktopLayout } from './desktopLayout';
import { NEW_CHAT, routeForTab, stepTab, tabForRoute, tabKey, type WorkspaceTab } from './workspaceTabs';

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
  confirmDiscard({
    filter: (id) => id === key,
    action: 'Close the tab',
    proceed: () => {
      const wasActive = useDesktopLayout.getState().activeTabKey === key;
      const next = useDesktopLayout.getState().closeTab(key);
      if (!wasActive) return;
      if (next) showTab(next);
      else goTab('HomeTab');
    },
  });
}

/** Shows a tab beside the one in front (side by side). Opening the tab in front beside itself does nothing. */
export function openBeside(tab: WorkspaceTab): void {
  if (useDesktopLayout.getState().activeTabKey === tabKey(tab)) return;
  useDesktopLayout.getState().setSplit(tab);
}

export function closeBeside(): void {
  const split = useDesktopLayout.getState().split;
  if (!split) return;
  confirmDiscard({ filter: (id) => id === tabKey(split), action: 'Close it', proceed: () => useDesktopLayout.getState().setSplit(null) });
}

/** Swaps the pane beside with the tab in front. */
export function swapBeside(): void {
  const { split, tabs, activeTabKey } = useDesktopLayout.getState();
  if (!split || split.id === NEW_CHAT) return;
  const front = tabs.find((t) => tabKey(t) === activeTabKey) ?? null;
  useDesktopLayout.getState().setSplit(front);
  showTab(split);
}

const MAX_SELECTION = 2000;

/** The text selected on the page, if any (the Windows app and the web). Capped, so only a selection ever goes to the model. */
export function selectedText(): string {
  const sel = (globalThis as { getSelection?: () => { toString: () => string } | null }).getSelection?.();
  return (sel?.toString() ?? '').trim().slice(0, MAX_SELECTION);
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
 * The assistant beside your work (addendum part 11): a chat opens next to the tool, document or file in front, in its project when
 * it has one. Text you selected is put in the message box, quoted, for you to send or change; nothing else from the page is sent.
 * Closing the assistant leaves the work in front as it was. When a chat is already in front, it is the assistant.
 */
export function toggleAssistant(): void {
  const { split } = useDesktopLayout.getState();
  if (split?.kind === 'chat') { closeBeside(); return; }
  const route = navigationRef.isReady() ? navigationRef.getCurrentRoute() : undefined;
  if (route?.name === 'Chat') return;
  const front = tabForRoute(route);
  const quote = selectedText();
  const projectId = projectInFront();
  const starter = quote ? `About this part${front?.title ? ` of ${front.title}` : ''}:\n\n${quote.split('\n').map((l) => `> ${l}`).join('\n')}\n\n` : undefined;
  useDesktopLayout.getState().setSplit({
    kind: 'chat', id: NEW_CHAT, title: 'Assistant',
    params: { ...(projectId ? { projectId } : {}), ...(starter ? { starter } : {}) },
  });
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
  const tab = useDesktopLayout.getState().popClosedTab();
  if (tab) showTab(tab);
}

/** Ctrl+1 to Ctrl+9 in a browser go to a tab; here Ctrl+Alt+1 to 9 do, and 9 is always the last tab. */
export function showTabAt(index: number): void {
  const { tabs } = useDesktopLayout.getState();
  const tab = index >= 8 ? tabs[tabs.length - 1] : tabs[index];
  if (tab) showTab(tab);
}
