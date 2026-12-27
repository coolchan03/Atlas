/**
 * One compact, expandable "Work details" line over a completed block of tool calls and results (S2-03). The full
 * tool rows stay available on tap and in the Work center record.
 */
import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { workDetailsLabel, type WorkGroupItem } from './workDetails';

interface WorkDetailsGroupProps {
  item: WorkGroupItem;
  /** Advanced AI usage details open the group by default. */
  defaultExpanded?: boolean;
  children: React.ReactNode;
}

export const WorkDetailsGroup: React.FC<WorkDetailsGroupProps> = ({ item, defaultExpanded = false, children }) => {
  const { colors } = useTheme();
  const [expanded, setExpanded] = useState(defaultExpanded);
  const label = workDetailsLabel(item.stepCount);
  return (
    <View style={styles.wrap} testID="work-details">
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`${label}. ${expanded ? 'Hide' : 'Show'} steps`}
        accessibilityState={{ expanded }}
        onPress={() => setExpanded((open) => !open)}
        style={[styles.row, { borderColor: colors.border, backgroundColor: colors.surface }]}
        testID="work-details-toggle"
      >
        <Icon name="tool" size={13} color={colors.textMuted} />
        <Text style={[styles.label, { color: colors.textSecondary }]} numberOfLines={1} testID="work-details-label">{label}</Text>
        <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={14} color={colors.textMuted} />
      </TouchableOpacity>
      {expanded && <View style={styles.content} testID="work-details-content">{children}</View>}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { marginHorizontal: SPACING.md, marginVertical: SPACING.xs },
  row: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: SPACING.xs,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: SPACING.sm,
    minHeight: 48,
  },
  label: { flex: 1, ...TYPOGRAPHY.bodySmall },
  content: { marginTop: SPACING.xs },
});
