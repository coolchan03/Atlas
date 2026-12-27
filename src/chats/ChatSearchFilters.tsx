import React from 'react';
import { ScrollView, TouchableOpacity, Text, StyleSheet } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import type { ChatDateRange, ChatFilters } from './chatFilters';

interface Option { id: string; name: string }
interface Props {
  filters: ChatFilters;
  onChange: (next: ChatFilters) => void;
  projects: Option[];
  agents: Option[];
}

const DATE_OPTIONS: Array<{ id: ChatDateRange; label: string }> = [
  { id: 'any', label: 'Any time' },
  { id: 'week', label: 'Past week' },
  { id: 'month', label: 'Past month' },
];

/** The filter chips under the chat search box. Each project, agent and date is one choice; locked and documents are on or off. */
export const ChatSearchFilters: React.FC<Props> = ({ filters, onChange, projects, agents }) => {
  const { colors } = useTheme();
  const chip = (opts: { key: string; label: string; selected: boolean; onPress: () => void }) => (
    <TouchableOpacity key={opts.key} testID={`chat-filter-${opts.key}`} accessibilityRole="button" accessibilityState={{ selected: opts.selected }}
      onPress={opts.onPress}
      style={[styles.chip, { borderColor: opts.selected ? colors.primary : colors.border, backgroundColor: opts.selected ? `${colors.primary}20` : colors.surface }]}>
      <Text style={[styles.chipText, { color: opts.selected ? colors.primary : colors.textSecondary }]}>{opts.label}</Text>
    </TouchableOpacity>
  );
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} testID="chat-search-filters">
      {DATE_OPTIONS.map((d) => chip({ key: `date-${d.id}`, label: d.label, selected: filters.dateRange === d.id, onPress: () => onChange({ ...filters, dateRange: d.id }) }))}
      {chip({ key: 'locked', label: 'Locked', selected: filters.lockedOnly, onPress: () => onChange({ ...filters, lockedOnly: !filters.lockedOnly }) })}
      {chip({ key: 'documents', label: 'Has documents', selected: filters.withDocuments, onPress: () => onChange({ ...filters, withDocuments: !filters.withDocuments }) })}
      {projects.map((p) => chip({ key: `project-${p.id}`, label: p.name, selected: filters.projectId === p.id, onPress: () => onChange({ ...filters, projectId: filters.projectId === p.id ? null : p.id }) }))}
      {agents.map((a) => chip({ key: `agent-${a.id}`, label: a.name, selected: filters.agentId === a.id, onPress: () => onChange({ ...filters, agentId: filters.agentId === a.id ? null : a.id }) }))}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  row: { gap: SPACING.sm, paddingVertical: SPACING.xs, alignItems: 'center' as const },
  chip: { borderWidth: 1, borderRadius: 14, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs + 2, minHeight: SIZES.touchTarget, justifyContent: 'center' as const },
  chipText: { ...TYPOGRAPHY.meta },
});
