/**
 * "See all" starters (HOME-03): one searchable list with Recent, Favorites and All templates. The list keeps the
 * same readiness checks and editable-draft behavior as the Home rows. Favorites and recents stay on the device.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { AppSheet } from '../../components/AppSheet';
import { StarterRow, STARTER_ROW_PADDING } from '../../components/GuidedWorkflowsCard';
import {
  buildStarterSections,
  type GuidedWorkflow,
  type GuidedWorkflowId,
  type GuidedWorkflowState,
} from '../../design/guidedWorkflows';
import { useTheme } from '../../theme';
import { SIZES, SPACING, TYPOGRAPHY, radius } from '../../design/tokens';
import { FONT_SIZE } from '../../constants';

export interface HomeStartersSeeAllProps {
  visible: boolean;
  onClose: () => void;
  onClosed?: () => void;
  state: GuidedWorkflowState;
  favorites: readonly GuidedWorkflowId[];
  recents: readonly GuidedWorkflowId[];
  onToggleFavorite: (workflow: GuidedWorkflow) => void;
  onStart: (workflow: GuidedWorkflow) => void;
  onFixPrerequisites: (workflow: GuidedWorkflow) => void;
}

export const HomeStartersSeeAll: React.FC<HomeStartersSeeAllProps> = ({
  visible, onClose, onClosed, state, favorites, recents, onToggleFavorite, onStart, onFixPrerequisites,
}) => {
  const { colors, shape } = useTheme();
  const [query, setQuery] = useState('');
  const searching = query.trim().length > 0;
  useEffect(() => { if (!visible) setQuery(''); }, [visible]);
  const sections = useMemo(() => buildStarterSections(favorites, recents, query), [favorites, recents, query]);
  const resultCount = sections.reduce((count, section) => count + section.items.length, 0);
  const cardRadius = radius('lg', shape.radius);
  return (
    <AppSheet visible={visible} onClose={onClose} onClosed={onClosed} title="All starters" snapPoints={['85%']}>
      <View testID="home-starters-sheet" style={styles.sheet}>
        <View style={[styles.searchBox, { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius('md', shape.radius) }]}>
          <Icon name="search" size={SIZES.icon.sm} color={colors.textMuted} />
          <TextInput
            testID="home-starters-search"
            value={query}
            onChangeText={setQuery}
            placeholder="Search starters"
            placeholderTextColor={colors.textMuted}
            accessibilityLabel="Search starters"
            returnKeyType="search"
            autoCorrect={false}
            style={[styles.searchInput, { color: colors.text }]}
          />
          {searching && (
            <Pressable
              testID="home-starters-clear-search"
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              onPress={() => setQuery('')}
              style={styles.iconButton}
            >
              <Icon name="x" size={SIZES.icon.sm} color={colors.textMuted} />
            </Pressable>
          )}
        </View>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          {searching && resultCount === 0 ? (
            <View testID="home-starters-empty" style={styles.empty}>
              <Text accessibilityRole="header" style={[styles.emptyTitle, { color: colors.text }]}>No starters match</Text>
              <Text style={[styles.emptyText, { color: colors.textSecondary }]}>Try fewer words, or show all starters.</Text>
              <Pressable
                testID="home-starters-empty-clear"
                accessibilityRole="button"
                accessibilityLabel="Clear search and show all starters"
                onPress={() => setQuery('')}
                style={styles.clearButton}
              >
                <Text style={[styles.clearText, { color: colors.primary }]}>Clear search</Text>
              </Pressable>
            </View>
          ) : sections.map((section) => (
            <View key={section.id} testID={`home-starters-section-${section.id}`} style={styles.section}>
              <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.textMuted }]}>{section.title}</Text>
              <View style={[styles.list, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: cardRadius }]}>
                {section.items.map((workflow, index) => (
                  <StarterRow
                    key={workflow.id}
                    workflow={workflow}
                    state={state}
                    onStart={onStart}
                    onFixPrerequisites={onFixPrerequisites}
                    testIDPrefix={`home-starters-${section.id}`}
                    favorite={favorites.includes(workflow.id)}
                    onToggleFavorite={onToggleFavorite}
                    showDetails={false}
                    divider={index < section.items.length - 1}
                  />
                ))}
              </View>
            </View>
          ))}
        </ScrollView>
      </View>
    </AppSheet>
  );
};

const styles = StyleSheet.create({
  sheet: { flex: 1, paddingHorizontal: SPACING.lg, paddingTop: SPACING.sm },
  searchBox: {
    flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingLeft: SPACING.md,
    borderWidth: 1, minHeight: SIZES.touchTarget,
  },
  searchInput: { flex: 1, minHeight: SIZES.touchTarget, paddingVertical: SPACING.sm, fontSize: FONT_SIZE.bodyLarge },
  iconButton: { width: SIZES.touchTarget, height: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center' },
  scroll: { flex: 1, marginTop: SPACING.sm },
  scrollContent: { paddingBottom: SPACING.xxl },
  section: { marginBottom: SPACING.lg },
  sectionTitle: {
    ...TYPOGRAPHY.label, textTransform: 'uppercase', paddingHorizontal: STARTER_ROW_PADDING, marginBottom: SPACING.xs,
  },
  list: { borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  empty: { alignItems: 'center', paddingVertical: SPACING.xxl, gap: SPACING.xs },
  emptyTitle: { ...TYPOGRAPHY.h2 },
  emptyText: { ...TYPOGRAPHY.bodySmall, textAlign: 'center' },
  clearButton: {
    minHeight: SIZES.touchTarget, minWidth: 48, paddingHorizontal: SPACING.md,
    alignItems: 'center', justifyContent: 'center', marginTop: SPACING.xs,
  },
  clearText: { ...TYPOGRAPHY.bodySmall },
});
