/** One tap for the days people pick most, so a date does not have to be typed. */
import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useThemedStyles } from '../theme';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { localDay } from '../utils/localDay';

const CHOICES = [{ id: 'today', label: 'Today', days: 0 }, { id: 'tomorrow', label: 'Tomorrow', days: 1 }, { id: 'week', label: 'In a week', days: 7 }] as const;

export const DayChips: React.FC<{ onPick: (day: string) => void; testID: string }> = ({ onPick, testID }) => {
  const styles = useThemedStyles(createStyles);
  const pick = (days: number) => { const day = new Date(); day.setDate(day.getDate() + days); onPick(localDay(day)); };
  return (
    <View style={styles.row}>
      {CHOICES.map((choice) => (
        <TouchableOpacity key={choice.id} onPress={() => pick(choice.days)} style={styles.chip} accessibilityRole="button" testID={`${testID}-${choice.id}`} accessibilityLabel={choice.label}>
          <Text style={styles.text}>{choice.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  row: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: SPACING.md, minHeight: SIZES.touchTarget, justifyContent: 'center' as const },
  text: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
});
