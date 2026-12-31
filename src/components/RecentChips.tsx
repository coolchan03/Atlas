/** The last few things run from a box, one tap to put one back. Shows nothing until there is something to show. */
import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useThemedStyles } from '../theme';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { useKept } from '../drafts/keptText';

export const RecentChips: React.FC<{ list: string; onPick: (text: string) => void }> = ({ list, onPick }) => {
  const styles = useThemedStyles(createStyles);
  const recent = useKept((s) => s.recents[list]);
  if (!recent?.length) return null;
  return (
    <View style={styles.wrap} testID={`recent-${list}`}>
      <Text style={styles.label}>Used before</Text>
      {recent.map((text, index) => (
        <TouchableOpacity key={text} onPress={() => onPick(text)} style={styles.chip} accessibilityRole="button" accessibilityLabel={`Use again: ${text}`} testID={`recent-${list}-${index}`}>
          <Text style={styles.text} numberOfLines={1}>{text}</Text>
        </TouchableOpacity>
      ))}
      <TouchableOpacity onPress={() => useKept.getState().forget(list)} style={styles.clear} accessibilityRole="button" accessibilityLabel="Forget what was used before" testID={`recent-${list}-forget`}>
        <Text style={styles.label}>Clear</Text>
      </TouchableOpacity>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  wrap: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, alignItems: 'center' as const, gap: SPACING.xs },
  label: { ...TYPOGRAPHY.meta, color: colors.textMuted },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: SPACING.sm, minHeight: SIZES.touchTarget, justifyContent: 'center' as const, maxWidth: '100%' as const, flexShrink: 1 },
  clear: { paddingHorizontal: SPACING.sm, minHeight: SIZES.touchTarget, justifyContent: 'center' as const },
  text: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
});
