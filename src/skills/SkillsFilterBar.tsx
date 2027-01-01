/** Labelled search box and filter chips for the Skills screen. */
import React from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY, FONT_SIZE } from '../constants';
import { SIZES } from '../design/tokens';
import { SKILL_FILTER_OPTIONS, type SkillFilter } from './skillScreenFilter';

type Colors = ReturnType<typeof useTheme>['colors'];

export interface SkillsFilterBarProps {
  colors: Colors;
  query: string;
  filter: SkillFilter;
  summary: string;
  onQuery: (query: string) => void;
  onFilter: (filter: SkillFilter) => void;
  onClearQuery: () => void;
  onReset: () => void;
}

export function SkillsFilterBar({ colors, query, filter, summary, onQuery, onFilter, onClearQuery, onReset }: SkillsFilterBarProps) {
  const active = query.trim() !== '' || filter !== 'all';
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="skill-filter-bar">
      <Text style={[styles.label, { color: colors.text }]}>Search skills</Text>
      <View style={styles.searchRow}>
        <TextInput
          value={query}
          onChangeText={onQuery}
          placeholder="Search by name or task"
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Search skills"
          style={[styles.input, { color: colors.text, borderColor: colors.border }]}
          testID="skill-search-input"
        />
        {query.length > 0 ? (
          <TouchableOpacity
            onPress={onClearQuery}
            style={[styles.clearButton, { borderColor: colors.border }]}
            accessibilityRole="button"
            accessibilityLabel="Clear skill search"
            testID="skill-search-clear"
          >
            <Icon name="x" size={20} color={colors.textSecondary} />
          </TouchableOpacity>
        ) : null}
      </View>
      <View style={styles.chipRow}>
        {SKILL_FILTER_OPTIONS.map((option) => {
          const selected = filter === option.id;
          return (
            <TouchableOpacity
              key={option.id}
              onPress={() => onFilter(option.id)}
              style={[
                styles.chip,
                { borderColor: selected ? colors.primary : colors.border },
                selected && { backgroundColor: colors.primary },
              ]}
              accessibilityRole="button"
              accessibilityLabel={`Show ${option.label} skills`}
              accessibilityState={{ selected }}
              testID={`skill-filter-${option.id}`}
            >
              <Text style={[styles.chipText, { color: selected ? colors.background : colors.text }]}>{option.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <View style={styles.summaryRow}>
        <Text style={[styles.summary, { color: colors.textSecondary }]} testID="skill-filter-summary">{summary}</Text>
        {active ? (
          <TouchableOpacity
            onPress={onReset}
            style={[styles.resetButton, { borderColor: colors.primary }]}
            accessibilityRole="button"
            accessibilityLabel="Clear search and filters"
            testID="skill-filter-reset"
          >
            <Text style={[styles.resetText, { color: colors.primary }]}>Clear filters</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 12, padding: SPACING.md, gap: SPACING.sm },
  label: { ...TYPOGRAPHY.label },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  input: { flex: 1, borderWidth: 1, borderRadius: 10, paddingHorizontal: SPACING.md, minHeight: SIZES.touchTarget, fontSize: FONT_SIZE.compact },
  clearButton: { minWidth: SIZES.touchTarget, minHeight: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 10 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  chip: { minHeight: SIZES.touchTarget, justifyContent: 'center', borderWidth: 1, borderRadius: 999, paddingHorizontal: SPACING.md },
  chipText: { ...TYPOGRAPHY.bodySmall },
  summaryRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: SPACING.sm },
  summary: { ...TYPOGRAPHY.bodySmall, flex: 1 },
  resetButton: { minHeight: SIZES.touchTarget, justifyContent: 'center', borderWidth: 1, borderRadius: 10, paddingHorizontal: SPACING.md },
  resetText: { ...TYPOGRAPHY.bodySmall },
});
