/** Search, order and narrow the gallery. */
import React from 'react';
import { ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { SIZES } from '../../design/tokens';
import { useProjectStore } from '../../stores/projectStore';
import { useGalleryPrefs } from '../../gallery/galleryPrefs';
import { NO_PROJECT } from '../../gallery/filterImages';

export const GalleryTools: React.FC<{ projects: string[] }> = ({ projects }) => {
  const styles = useThemedStyles(createStyles);
  const { query, project, favoritesOnly, oldestFirst, set } = useGalleryPrefs();
  const known = useProjectStore((s) => s.projects);
  // A locked project is not named here.
  const name = (id: string) => {
    if (id === NO_PROJECT) return 'No project';
    const found = known.find((p) => p.id === id);
    return found?.pinVerifier ? 'Locked project' : found?.name ?? 'Deleted project';
  };
  const chip = ({ id, label, on, press }: { id: string; label: string; on: boolean; press: () => void }) => (
    <TouchableOpacity key={id} onPress={press} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }} style={[styles.chip, on && styles.chipOn]} testID={id}>
      <Text style={on ? styles.chipTextOn : styles.chipText}>{label}</Text>
    </TouchableOpacity>
  );
  return (
    <View style={styles.box}>
      <View style={styles.searchRow}>
        <TextInput value={query} onChangeText={(q) => set({ query: q })} placeholder="Search by what was asked for" placeholderTextColor={styles.chipText.color}
          accessibilityLabel="Search pictures" autoCorrect={false} returnKeyType="search" style={styles.input} testID="gallery-search" />
        {!!query && (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Clear picture search" onPress={() => set({ query: '' })} style={styles.clearButton} testID="gallery-search-clear">
            <Icon name="x" size={18} color={styles.chipText.color} />
          </TouchableOpacity>
        )}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} keyboardShouldPersistTaps="handled">
        {chip({ id: 'gallery-sort', label: oldestFirst ? 'Oldest first' : 'Latest first', on: false, press: () => set({ oldestFirst: !oldestFirst }) })}
        {chip({ id: 'gallery-favorites', label: 'Starred', on: favoritesOnly, press: () => set({ favoritesOnly: !favoritesOnly }) })}
        {projects.length > 1 ? projects.map((id) => chip({ id: `gallery-project-${id}`, label: name(id), on: project === id, press: () => set({ project: project === id ? null : id }) })) : null}
      </ScrollView>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  box: { paddingHorizontal: SPACING.md, paddingTop: SPACING.sm, gap: SPACING.xs },
  searchRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs },
  input: { ...TYPOGRAPHY.bodySmall, flex: 1, minHeight: SIZES.touchTarget, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm },
  clearButton: { width: SIZES.touchTarget, height: SIZES.touchTarget, alignItems: 'center' as const, justifyContent: 'center' as const, borderWidth: 1, borderColor: colors.border, borderRadius: 8 },
  row: { gap: SPACING.xs },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: 14, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, minHeight: SIZES.touchTarget, justifyContent: 'center' as const },
  chipOn: { borderColor: colors.primary },
  chipText: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  chipTextOn: { ...TYPOGRAPHY.meta, color: colors.primary },
});
