/**
 * The two pieces of a project page that change with its kind: the workspace tools row
 * (Business workspace, Code workspace...) and the "More for this project" fold that keeps
 * the less-used panels one tap away instead of removing them.
 */
import React from 'react';
import { Text, TouchableOpacity, View, StyleSheet } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY, SIZES, radius } from '../design/tokens';
import type { ProjectTool } from './projectWorkspace';

interface RowProps { icon: string; label: string; sub: string; testID: string; onPress: () => void; trailing?: string; expanded?: boolean }

function Row({ icon, label, sub, testID, onPress, trailing = 'chevron-right', expanded }: RowProps) {
  const { colors, shape } = useTheme();
  return (
    <TouchableOpacity testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={sub}
      accessibilityState={expanded === undefined ? undefined : { expanded }} onPress={onPress}
      style={[styles.row, { borderColor: colors.border, borderRadius: radius('md', shape.radius) }]}>
      <Icon name={icon} size={SIZES.icon.md} color={colors.primary} />
      <View style={styles.text}>
        <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
        <Text style={[styles.sub, { color: colors.textSecondary }]}>{sub}</Text>
      </View>
      <Icon name={trailing} size={SIZES.icon.sm} color={colors.textMuted} />
    </TouchableOpacity>
  );
}

export function ProjectToolsPanel({ title, tools, onOpen }: { title: string; tools: ProjectTool[]; onOpen: (t: ProjectTool) => void }) {
  const { colors } = useTheme();
  if (!tools.length) return null;
  return (
    <View style={styles.wrap} testID="project-tools">
      <Text style={[styles.heading, { color: colors.textMuted }]}>{title}</Text>
      {tools.map((t) => (
        <Row key={t.id} icon={t.icon} label={t.label} sub={t.sub} testID={t.testID ?? `project-tool-${t.id}`} onPress={() => onOpen(t)} />
      ))}
    </View>
  );
}

export function ProjectMoreToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <View style={styles.wrap}>
      <Row icon={open ? 'chevron-up' : 'chevron-down'} trailing={open ? 'minus' : 'plus'} label="More for this project"
        sub={open ? 'Hide the other parts of this project' : 'Study, notebooks, snapshots and the other parts'}
        testID="project-more-toggle" onPress={onToggle} expanded={open} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: SPACING.md, gap: SPACING.xs },
  heading: { ...TYPOGRAPHY.meta, marginHorizontal: SPACING.lg },
  row: { flexDirection: 'row', alignItems: 'center', marginHorizontal: SPACING.lg, padding: SPACING.md, borderWidth: 1, minHeight: SIZES.touchTarget },
  text: { marginLeft: SPACING.md, flex: 1 },
  label: { ...TYPOGRAPHY.body },
  sub: { ...TYPOGRAPHY.meta },
});
