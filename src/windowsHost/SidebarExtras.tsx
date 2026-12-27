/**
 * The quiet part of the Windows app's chat list: one short line on what is running (scheduled tasks and watchers),
 * shown only when there is something. The Tools list itself is the Tools destination in the sidebar, not repeated here.
 */
import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useSchedule } from '../schedule/store';
import { watcherRows } from '../watchers/watchers';
import { activityLine } from './chatFirst';

type Open = (screen: string, params?: object) => void;

/** What is running now: scheduled tasks and enabled watchers. Renders nothing when nothing is running. */
export function SidebarActivity({ open }: { open: Open }) {
  const { colors } = useTheme();
  const tasks = useSchedule((s) => s.tasks);
  const line = useMemo(() => {
    const watching = watcherRows(tasks).filter((w) => w.enabled).length;
    const scheduled = tasks.filter((t) => t.enabled).length - watching;
    return activityLine(watching, scheduled);
  }, [tasks]);
  if (!line) return null;
  return (
    <TouchableOpacity accessibilityRole="button" onPress={() => open('Schedule')} style={styles.item} testID="sidebar-activity">
      <Icon name="activity" size={14} color={colors.textMuted} />
      <Text style={[styles.small, { color: colors.textMuted }]} numberOfLines={1}>{line}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs },
  small: { ...TYPOGRAPHY.bodySmall, flexShrink: 1 },
});
