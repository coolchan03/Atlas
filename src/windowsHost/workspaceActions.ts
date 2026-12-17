/**
 * What the Windows app's tab strip, menus and shortcuts do with tabs: show one, close one and move to its neighbour, step to
 * the next or previous, reopen the last closed. Every caller goes through here, so a tab opens the same way from the sidebar,
 * the menu, a shortcut, a right-click or a drag.
 */
import { go, goTab } from '../shell/destinations';
import { useDesktopLayout } from './desktopLayout';
import { routeForTab, stepTab, tabKey, type WorkspaceTab } from './workspaceTabs';

export function showTab(tab: WorkspaceTab): void {
  useDesktopLayout.getState().openTab(tab);
  const route = routeForTab(tab);
  go(route.name, route.params);
}

/** Closes a tab. When it was in front, the neighbour comes forward; with no tab left the window goes Home. */
export function closeTab(key: string): void {
  const { activeTabKey, tabs } = useDesktopLayout.getState();
  if (!tabs.some((t) => tabKey(t) === key)) return;
  const next = useDesktopLayout.getState().closeTab(key);
  if (activeTabKey !== key) return;
  if (next) showTab(next);
  else goTab('HomeTab');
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
