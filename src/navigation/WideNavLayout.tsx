import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { CommandPalette } from './CommandPalette';
import { ShortcutsList } from './ShortcutsList';
import { FindOnPageBar } from '../components/FindOnPageBar';
import { TelegramBridgeHost } from '../messaging/TelegramBridgeHost';
import { currentTarget } from '../platform/featureSupport';
import { useShell } from '../design/useShell';
import { useShellPrefs } from '../design/shellPrefs';
import { computeWindowGeometry, INSPECTOR_DEFAULT } from '../workspace/windowLayout';
import { useKeyboardShortcuts } from './useKeyboardShortcuts';
import { PaneDivider } from '../windowsHost/PaneDivider';
import { DesktopNav } from '../windowsHost/DesktopNav';
import { DesktopInspector } from '../windowsHost/DesktopInspector';
import { WorkspaceTabs } from '../windowsHost/WorkspaceTabs';
import { ExpandedItem } from '../windowsHost/ExpandedItem';
import { LayoutsSheet } from '../windowsHost/LayoutsSheet';
import { SIDEBAR_DEFAULT, SPLIT_DEFAULT, useDesktopLayout } from '../windowsHost/desktopLayout';
import { dividerWidthAfterDoubleClick } from '../windowsHost/desktopConveniences';
import { setWorkspacePresenter } from '../widgets/host';
import { DesktopSplitPane } from './DesktopSplitPane';
import { showTab } from '../windowsHost/workspaceActions';
import { tabKey } from '../windowsHost/workspaceTabs';
import { storesReady } from '../windowsHost/storesReady';
import { navigationRef } from '../utils/navigationRef';
import { useChatFirstDesktop } from '../windowsHost/chatFirstLayout';
import { ACTION_HANDLERS } from './shortcutActions';
import { WideFrameContext } from '../components/WideFrameContext';
import type { ShortcutAction } from './keyboardShortcuts';

export { HIDDEN_BAR, useChatFirstDesktop } from '../windowsHost/chatFirstLayout';

let started = false;
/** Tab pages the app can open on. Opening on a chat or a saved tab replaces only these, never a page a link opened. */
const START_TABS = new Set(['HomeTab', 'ChatsTab', 'ProjectsTab']);

/**
 * Once per run, when the app has opened on a start page: reopens the tab that was in front last time (when that is on), or moves
 * to a new chat (when "Open on a new chat" is on). Otherwise the app stays on Home. Waits up to 3 seconds for navigation.
 */
export function openOnStart(chatFirst: boolean, tries = 100): void {
  if (started) return;
  // The tab from last time is reopened only once the saved chats and tabs have loaded.
  if (!navigationRef.isReady() || !storesReady()) {
    if (tries > 0) setTimeout(() => openOnStart(chatFirst, tries - 1), 100);
    return;
  }
  started = true;
  const name = navigationRef.getCurrentRoute()?.name;
  if (!name || !START_TABS.has(name)) return;
  const { restoreSession, tabs, activeTabKey } = useDesktopLayout.getState();
  const last = restoreSession ? tabs.find((t) => tabKey(t) === activeTabKey) : undefined;
  if (last) showTab(last);
  else if (chatFirst) navigationRef.navigate('Chat' as never);
}

/** Opens a new chat on start; kept for the "Open on a new chat" setting and its tests. */
export const openOnChat = (tries = 100): void => openOnStart(true, tries);

/** For tests: lets openOnStart run again. */
export const resetOpenOnChat = (): void => { started = false; };

/** The pane beside the main tab, kept so the main tab never gets narrower than the minimum pane width. 0 when it does not fit. */
export function fitSplit(wanted: number, area: number): number {
  return computeWindowGeometry({
    availableWidth: area, sidebarWidth: 0, sidebarCollapsed: true, inspectorOpen: false,
    inspectorWidth: INSPECTOR_DEFAULT, inspectorDock: 'right', splitOpen: true, splitWidth: wanted,
  }).beside;
}

/** The inspector's width, kept so the main pane never gets narrower than the minimum pane width. 0 when it does not fit. */
export function fitInspector(wanted: number, area: number): number {
  return computeWindowGeometry({
    availableWidth: area, sidebarWidth: 0, sidebarCollapsed: true, inspectorOpen: true,
    inspectorWidth: wanted, inspectorDock: 'right', splitOpen: false, splitWidth: 0,
  }).inspector;
}

/**
 * The frame around every screen. Phones and tablets: the keyboard shortcuts, the command palette and the find bar; their own
 * navigation comes from AppNavigator. The Windows app (spec part 3): the desktop sidebar (or its icon rail), workspace tabs over the
 * screen, an optional inspector on the right with dividers to resize both, layouts, expanded widgets and the native menu's actions.
 * Phone navigation is never drawn on Windows. Changing the frame keeps every screen mounted, so drafts and open documents stay.
 */
export const WideNavLayout: React.FC<{ enabled: boolean; children: React.ReactNode }> = ({ enabled, children }) => {
  useKeyboardShortcuts(enabled);
  const windows = currentTarget() === 'windows';
  useEffect(() => {
    const host = (globalThis as { atlasHost?: { onMenuAction?: (cb: (action: string) => void) => (() => void) } }).atlasHost;
    if (!enabled || !windows || !host?.onMenuAction) return;
    return host.onMenuAction((action) => {
      const handler = ACTION_HANDLERS[action as ShortcutAction];
      if (handler) handler();
    });
  }, [enabled, windows]);
  const shell = useShell();
  const sidebarWidth = useDesktopLayout((s) => s.sidebarWidth);
  const setSidebarWidth = useDesktopLayout((s) => s.setSidebarWidth);
  const inspectorWidth = useDesktopLayout((s) => s.inspectorWidth);
  const setInspectorWidth = useDesktopLayout((s) => s.setInspectorWidth);
  const inspectorDock = useDesktopLayout((s) => s.inspectorDock);
  const inspectorOpen = useShellPrefs((s) => s.inspectorOpen);
  const split = useDesktopLayout((s) => !!s.split);
  const splitWidth = useDesktopLayout((s) => s.splitWidth);
  const setSplitWidth = useDesktopLayout((s) => s.setSplitWidth);
  const chatFirst = useChatFirstDesktop();
  const desktop = enabled && shell.kind === 'desktop';
  // A tool's "Open larger" opens the same instance as a workspace tab here, instead of a screen of its own.
  useEffect(() => {
    if (!desktop) return undefined;
    setWorkspacePresenter((instance) => { showTab({ kind: 'widget', id: instance.id }); return true; }, 'desktop');
    return () => setWorkspacePresenter(undefined, 'desktop');
  }, [desktop]);
  useEffect(() => { if (enabled && windows) openOnStart(chatFirst); }, [enabled, windows, chatFirst]);
  if (!enabled) return <>{children}<FindOnPageBar />{windows ? <TelegramBridgeHost /> : null}</>;
  const common = (
    <>
      <CommandPalette />
      <ShortcutsList />
      <FindOnPageBar />
      {windows ? <TelegramBridgeHost /> : null}
    </>
  );
  if (shell.kind !== 'desktop') return <View style={styles.fill}>{children}{common}</View>;
  // The shared window rules decide the sidebar, inspector, split pane and main pane widths and which side the inspector docks on.
  const area = Math.max(0, (shell.panes[0]?.width ?? 0) + (shell.panes[1]?.width ?? 0));
  const windowWidth = area + shell.navWidth;
  const availableWidth = Math.max(0, windowWidth - (shell.navCollapsed ? shell.navWidth : 0));
  const geometry = computeWindowGeometry({
    availableWidth, sidebarWidth: shell.navCollapsed ? SIDEBAR_DEFAULT : shell.navWidth, sidebarCollapsed: shell.navCollapsed,
    inspectorOpen, inspectorWidth, inspectorDock, splitOpen: split, splitWidth,
  });
  const inspector = geometry.inspectorVisible ? geometry.inspector : 0;
  const beside = geometry.besideVisible ? geometry.beside : 0;
  const inspectorPane = inspector ? (
    <>
      <PaneDivider width={inspector} invert onResize={setInspectorWidth} onReset={() => setInspectorWidth(dividerWidthAfterDoubleClick(INSPECTOR_DEFAULT))}
        accessibilityLabel="Drag to resize the inspector" testID="inspector-divider" />
      <DesktopInspector width={inspector} />
    </>
  ) : null;
  const workspace = (
    <View style={styles.fill} testID="desktop-workspace">
      <WorkspaceTabs />
      <View style={styles.row}>
        <WideFrameContext.Provider value><View style={styles.fill}>{children}</View></WideFrameContext.Provider>
        {beside ? (
          <>
            <PaneDivider width={beside} invert onResize={setSplitWidth} onReset={() => setSplitWidth(dividerWidthAfterDoubleClick(SPLIT_DEFAULT))}
              accessibilityLabel="Drag to resize the pane beside" testID="split-divider" />
            <DesktopSplitPane width={beside} />
          </>
        ) : null}
      </View>
    </View>
  );
  return (
    <View style={styles.row} testID="desktop-shell">
      <DesktopNav />
      {geometry.sidebarVisible ? (
        <PaneDivider width={sidebarWidth} onResize={setSidebarWidth} onReset={() => setSidebarWidth(dividerWidthAfterDoubleClick(SIDEBAR_DEFAULT))}
          accessibilityLabel="Drag to resize the sidebar" testID="sidebar-divider" />
      ) : null}
      {inspectorPane && geometry.inspectorDock === 'left' ? <View style={styles.row} testID="inspector-slot-left">{inspectorPane}</View> : null}
      {workspace}
      {inspectorPane && geometry.inspectorDock === 'right' ? <View style={styles.row} testID="inspector-slot-right">{inspectorPane}</View> : null}
      <ExpandedItem />
      <LayoutsSheet />
      {common}
    </View>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flex: 1, flexDirection: 'row' },
});
