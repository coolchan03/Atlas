/**
 * The quiet parts of the Windows app's chat list in chat-first mode: a folded Tools list, a short line on what is
 * running, and a row of the app's other places at the foot. Chats stay the main thing; the rest is one click away.
 */
import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useAppStore } from '../stores';
import { useSchedule } from '../schedule/store';
import { watcherRows } from '../watchers/watchers';
import { resolveNavBar } from '../utils/navBar';
import { isScreenShown } from '../platform/featureSupport';
import { useDesktopLayout } from './desktopLayout';
import { activityLine, DESKTOP_TOOLS, desktopPlaces } from './chatFirst';

type Open = (screen: string, params?: object) => void;

export function SidebarTools({ open }: { open: Open }) {
  const { colors } = useTheme();
  const toolsOpen = useDesktopLayout((s) => s.toolsOpen);
  const setToolsOpen = useDesktopLayout((s) => s.setToolsOpen);
  const tasks = useSchedule((s) => s.tasks);
  const line = useMemo(() => {
    const watching = watcherRows(tasks).filter((w) => w.enabled).length;
    const scheduled = tasks.filter((t) => t.enabled).length - watching;
    return activityLine(watching, scheduled);
  }, [tasks]);
  const tools = DESKTOP_TOOLS.filter((t) => isScreenShown(t.screen));
  return (
    <View testID="sidebar-tools">
      <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: toolsOpen }} onPress={() => setToolsOpen(!toolsOpen)} style={styles.item} testID="sidebar-tools-toggle">
        <Icon name={toolsOpen ? 'chevron-down' : 'chevron-right'} size={16} color={colors.textMuted} />
        <Text style={[styles.text, { color: colors.textSecondary }]}>Tools</Text>
      </TouchableOpacity>
      {toolsOpen ? tools.map((t) => (
        <TouchableOpacity key={t.id} accessibilityRole="button" onPress={() => open(t.screen, t.params)} style={[styles.item, styles.indent]} testID={`sidebar-tool-${t.id}`}>
          <Icon name={t.icon} size={14} color={colors.textMuted} />
          <Text style={[styles.small, { color: colors.textSecondary }]} numberOfLines={1}>{t.label}</Text>
        </TouchableOpacity>
      )) : null}
      {line ? (
        <TouchableOpacity accessibilityRole="button" onPress={() => open('Schedule')} style={styles.item} testID="sidebar-activity">
          <Icon name="activity" size={14} color={colors.textMuted} />
          <Text style={[styles.small, { color: colors.textMuted }]} numberOfLines={1}>{line}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

export function SidebarPlaces({ open }: { open: Open }) {
  const { colors } = useTheme();
  const navBar = useAppStore((s) => s.settings?.navBar);
  const places = useMemo(() => {
    const { order, visible } = resolveNavBar(navBar);
    return desktopPlaces(order, visible);
  }, [navBar]);
  return (
    <View style={[styles.places, { borderColor: colors.border }]} testID="sidebar-places">
      {places.map((p) => (
        <TouchableOpacity key={p.id} accessibilityRole="button" accessibilityLabel={p.label} onPress={() => open('Main', { screen: p.route })} style={styles.place} testID={`sidebar-place-${p.id}`}>
          <Icon name={p.icon} size={16} color={colors.textSecondary} />
          <Text style={[styles.tiny, { color: colors.textMuted }]} numberOfLines={1}>{p.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs },
  indent: { paddingLeft: SPACING.md + SPACING.lg },
  text: { ...TYPOGRAPHY.body },
  small: { ...TYPOGRAPHY.bodySmall, flexShrink: 1 },
  tiny: { ...TYPOGRAPHY.meta },
  places: { flexDirection: 'row', flexWrap: 'wrap', borderTopWidth: 1, paddingTop: SPACING.sm, paddingHorizontal: SPACING.xs },
  place: { alignItems: 'center', paddingHorizontal: SPACING.xs, paddingVertical: SPACING.xs, minWidth: 56 },
});
