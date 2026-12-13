import React from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { CommandPalette } from '../components/CommandPalette';
import { currentTarget } from '../platform/featureSupport';
import { DesktopSidebar } from './DesktopSidebar';
import { useKeyboardShortcuts } from './useKeyboardShortcuts';
import { PaneDivider } from '../windowsHost/PaneDivider';
import { ChatTabs } from '../windowsHost/ChatTabs';
import { SIDEBAR_DEFAULT, useDesktopLayout } from '../windowsHost/desktopLayout';

/** A window at least this wide has room for the chat list beside the tab rail and the screen. */
export const DESKTOP_SIDEBAR_MIN_WIDTH = 1100;

/** The chat list shows only in the Windows app, and only when the window is wide enough. */
export const showsDesktopSidebar = (target: string, width: number): boolean =>
  target === 'windows' && width >= DESKTOP_SIDEBAR_MIN_WIDTH;

/**
 * Wide layouts (medium and expanded) have one navigation: the tab navigator's left rail (AppNavigator sets it). This wrapper adds
 * the keyboard shortcuts and the command palette and gives the screens the full width. The Windows app also gets a chat list on the
 * left of a wide window, a divider to drag its width, and chat tabs across the top. Phones render nothing extra.
 */
export const WideNavLayout: React.FC<{ enabled: boolean; children: React.ReactNode }> = ({ enabled, children }) => {
  useKeyboardShortcuts(enabled);
  const { width } = useWindowDimensions();
  const sidebarWidth = useDesktopLayout((s) => s.sidebarWidth);
  const setSidebarWidth = useDesktopLayout((s) => s.setSidebarWidth);
  if (!enabled) return <>{children}</>;
  const sidebar = showsDesktopSidebar(currentTarget(), width);
  return (
    <View style={sidebar ? styles.row : styles.fill}>
      {sidebar ? <DesktopSidebar /> : null}
      {sidebar ? <PaneDivider width={sidebarWidth} onResize={setSidebarWidth} onReset={() => setSidebarWidth(SIDEBAR_DEFAULT)} /> : null}
      <View style={styles.fill}>
        {sidebar ? <ChatTabs /> : null}
        {children}
      </View>
      <CommandPalette />
    </View>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flex: 1, flexDirection: 'row' },
});
