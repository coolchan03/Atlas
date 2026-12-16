import React, { useEffect } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { CommandPalette } from '../components/CommandPalette';
import { ShortcutsList } from '../components/ShortcutsList';
import { FindOnPageBar } from '../components/FindOnPageBar';
import { TelegramBridgeHost } from '../messaging/TelegramBridgeHost';
import { currentTarget } from '../platform/featureSupport';
import { DesktopSidebar } from './DesktopSidebar';
import { useKeyboardShortcuts } from './useKeyboardShortcuts';
import { PaneDivider } from '../windowsHost/PaneDivider';
import { ChatTabs } from '../windowsHost/ChatTabs';
import { SIDEBAR_DEFAULT, useDesktopLayout } from '../windowsHost/desktopLayout';
import { navigationRef } from '../utils/navigationRef';
import { showsDesktopSidebar, useChatFirstDesktop } from '../windowsHost/chatFirstLayout';
import { ACTION_HANDLERS } from './shortcutActions';
import type { ShortcutAction } from './keyboardShortcuts';

export { DESKTOP_SIDEBAR_MIN_WIDTH, HIDDEN_BAR, showsDesktopSidebar, useChatFirstDesktop } from '../windowsHost/chatFirstLayout';

let openedOnChat = false;
/** Tab pages the app can open on. Opening on a chat replaces only these, never a page a link opened. */
const START_TABS = new Set(['HomeTab', 'ChatsTab', 'ProjectsTab']);

/** Once per run, when the app has opened on a tab page, moves to a new chat. Waits up to 3 seconds for navigation to be ready. */
export function openOnChat(tries = 30): void {
  if (openedOnChat) return;
  if (!navigationRef.isReady()) {
    if (tries > 0) setTimeout(() => openOnChat(tries - 1), 100);
    return;
  }
  openedOnChat = true;
  const name = navigationRef.getCurrentRoute()?.name;
  if (name && START_TABS.has(name)) navigationRef.navigate('Chat' as never);
}

/** For tests: lets openOnChat run again. */
export const resetOpenOnChat = (): void => { openedOnChat = false; };

/**
 * Wide layouts (medium and expanded) have one navigation: the tab navigator's left rail (AppNavigator sets it). This wrapper adds
 * the keyboard shortcuts and the command palette and gives the screens the full width. The Windows app also gets a chat list on the
 * left of a wide window, a divider to drag its width, and chat tabs across the top. Phones render nothing extra.
 */
export const WideNavLayout: React.FC<{ enabled: boolean; children: React.ReactNode }> = ({ enabled, children }) => {
  useKeyboardShortcuts(enabled);
  useEffect(() => {
    const host = (globalThis as { atlasHost?: { onMenuAction?: (cb: (action: string) => void) => (() => void) } }).atlasHost;
    if (!enabled || currentTarget() !== 'windows' || !host?.onMenuAction) return;
    return host.onMenuAction((action) => {
      const handler = ACTION_HANDLERS[action as ShortcutAction];
      if (handler) handler();
    });
  }, [enabled]);
  const { width } = useWindowDimensions();
  const sidebarWidth = useDesktopLayout((s) => s.sidebarWidth);
  const setSidebarWidth = useDesktopLayout((s) => s.setSidebarWidth);
  const chatFirst = useChatFirstDesktop();
  useEffect(() => { if (enabled && chatFirst) openOnChat(); }, [enabled, chatFirst]);
  if (!enabled) return <>{children}<FindOnPageBar />{currentTarget() === 'windows' ? <TelegramBridgeHost /> : null}</>;
  const sidebar = showsDesktopSidebar(currentTarget(), width);
  return (
    <View style={sidebar ? styles.row : styles.fill}>
      {sidebar ? <DesktopSidebar chatFirst={chatFirst} /> : null}
      {sidebar ? <PaneDivider width={sidebarWidth} onResize={setSidebarWidth} onReset={() => setSidebarWidth(SIDEBAR_DEFAULT)} /> : null}
      <View style={styles.fill}>
        {sidebar ? <ChatTabs /> : null}
        {children}
      </View>
      <CommandPalette />
      <ShortcutsList />
      <FindOnPageBar />
      {currentTarget() === 'windows' ? <TelegramBridgeHost /> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flex: 1, flexDirection: 'row' },
});
