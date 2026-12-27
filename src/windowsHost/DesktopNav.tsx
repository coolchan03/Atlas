/**
 * The Windows app's left side: the Atlantis destinations (Home, Chats, Projects, Agents, Artifacts, Tools, Tasks, Settings, or
 * the person's own arrangement), then the chat list (new chat, coding, tools, recent chats), and the Atlas emergency shortcut at
 * the foot. Folded, or on a narrow window, it is an icon rail with the destinations and the emergency shortcut only. Which form
 * and how wide come from the shell plan (useShell), so the same rules decide it everywhere. Never the phone bar.
 */
import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View, type PressableStateCallbackType } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { A11Y, SIZES } from '../design/tokens';
import { AtlantisMark, AtlantisWordmark } from '../design/AtlantisMark';
import { useShell } from '../design/useShell';
import { useShellPrefs } from '../design/shellPrefs';
import { useAppStore } from '../stores';
import { NAV_ITEMS, resolveShellNav, type NavItem } from '../utils/navBar';
import { go, goTab, openEmergency } from '../shell/destinations';
import { DesktopSidebar } from '../navigation/DesktopSidebar';
import { ProjectsSidebar } from './ProjectsSidebar';
import { useCurrentRoute } from './useCurrentRoute';
import { isScreenShown } from '../platform/featureSupport';

type HoverState = PressableStateCallbackType & { hovered?: boolean; focused?: boolean };

export const openNavItem = (item: NavItem): void => (item.target ? go(item.target) : goTab(item.route));

/** True when the screen in front belongs to this destination (its tab page or the full screen it opens). */
export const isNavItemActive = (item: NavItem, routeName: string | undefined): boolean =>
  !!routeName && (routeName === item.route || routeName === item.target);

export const DesktopNav: React.FC = () => {
  const { colors } = useTheme();
  const shell = useShell();
  const navBar = useAppStore((s) => s.settings?.navBar);
  const toggleSidebar = useShellPrefs((s) => s.toggleSidebar);
  const route = useCurrentRoute();
  const items = useMemo(() => {
    const { visible } = resolveShellNav(navBar, shell.destinations);
    const list = visible.map((id) => NAV_ITEMS.find((i) => i.id === id)).filter((i): i is NavItem => !!i);
    // Settings stays in the Windows sidebar even when a saved bar arrangement hides it (for example one made on a phone).
    if (!list.some((i) => i.id === 'settings')) {
      const settings = NAV_ITEMS.find((i) => i.id === 'settings');
      if (settings) list.push(settings);
    }
    return list;
  }, [navBar, shell.destinations]);
  // While the person is in Projects (the list or a project page), the sidebar shows the projects list instead of the chats.
  const inProjects = !!route?.name && (route.name === 'ProjectsTab' || route.name.startsWith('Project'));
  const collapsed = shell.navCollapsed;
  const rowStyle = (active: boolean) => ({ pressed, hovered, focused }: HoverState) => [
    collapsed ? styles.railItem : styles.item,
    { minHeight: shell.targetSize, borderColor: focused ? colors.borderFocus : 'transparent' },
    (active || pressed || hovered) && { backgroundColor: active ? colors.surfaceHover : colors.surfaceLight },
  ];

  return (
    <View
      style={[styles.nav, { width: shell.navWidth, backgroundColor: colors.surface, borderColor: colors.border }]}
      accessibilityRole="menubar"
      testID={collapsed ? 'desktop-nav-rail' : 'desktop-nav'}
    >
      <View style={[styles.header, collapsed && styles.headerRail]}>
        {collapsed ? <AtlantisMark size={28} /> : <AtlantisWordmark size={22} />}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={collapsed ? 'Unfold the sidebar' : 'Fold the sidebar to icons'}
          onPress={toggleSidebar}
          style={rowStyle(false)}
          testID="desktop-nav-toggle"
        >
          <Icon name={collapsed ? 'chevrons-right' : 'chevrons-left'} size={SIZES.icon.sm} color={colors.textMuted} />
        </Pressable>
      </View>
      <View accessibilityRole="tablist">
        {items.map((item) => {
          const active = isNavItemActive(item, route?.name);
          return (
            <Pressable
              key={item.id}
              accessibilityRole="tab"
              accessibilityLabel={item.label}
              accessibilityState={{ selected: active }}
              onPress={() => openNavItem(item)}
              style={rowStyle(active)}
              testID={`desktop-nav-${item.id}`}
            >
              <Icon name={item.icon} size={SIZES.icon.md} color={active ? colors.primary : colors.textSecondary} />
              <Text numberOfLines={1} style={[collapsed ? styles.railLabel : styles.label, { color: active ? colors.text : colors.textSecondary }]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {collapsed ? <View style={styles.fill} /> : (
        <View style={[styles.fill, styles.chats, { borderColor: colors.border }]}>
          {inProjects ? <ProjectsSidebar /> : <DesktopSidebar />}
        </View>
      )}
      {isScreenShown('Emergency') && (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Atlas emergency agent"
        accessibilityHint="Opens the offline emergency tools"
        onPress={openEmergency}
        style={rowStyle(route?.name === 'Emergency')}
        testID="desktop-nav-emergency"
      >
        <Icon name="alert-triangle" size={SIZES.icon.md} color={colors.error} />
        <Text numberOfLines={1} style={[collapsed ? styles.railLabel : styles.label, { color: colors.error }]}>{collapsed ? 'SOS' : 'Atlas emergency'}</Text>
      </Pressable>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  nav: { borderRightWidth: 1, paddingVertical: SPACING.sm },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: SPACING.sm, paddingBottom: SPACING.sm },
  headerRail: { flexDirection: 'column', gap: SPACING.xs },
  item: {
    flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingHorizontal: SPACING.md, marginHorizontal: SPACING.xs,
    borderRadius: 6, borderWidth: A11Y.focusRingWidth,
  },
  railItem: { alignItems: 'center', justifyContent: 'center', paddingVertical: SPACING.xs, marginHorizontal: SPACING.xs, borderRadius: 6, borderWidth: A11Y.focusRingWidth },
  label: { ...TYPOGRAPHY.body, flexShrink: 1 },
  railLabel: { ...TYPOGRAPHY.meta, textAlign: 'center' },
  fill: { flex: 1 },
  chats: { borderTopWidth: 1, marginTop: SPACING.sm },
});
