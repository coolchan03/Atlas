import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useTheme, useThemedStyles } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useAnswerStrictness } from './answerStrictnessStore';
import type { AnswerStrictness } from './shortAnswer';

const OPTIONS: Array<{ value: AnswerStrictness; label: string; testID: string }> = [
  { value: 'strict', label: 'Exact wording', testID: 'practice-strict' },
  { value: 'loose', label: 'Allow one-letter typos', testID: 'practice-loose' },
];

/** Switches how closely typed answers must match the key. One setting for every practice and square check. */
export const StrictnessToggle: React.FC = () => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const strictness = useAnswerStrictness((s) => s.strictness);
  const setStrictness = useAnswerStrictness((s) => s.setStrictness);
  return (
    <View style={styles.row} testID="practice-strictness">
      {OPTIONS.map((o) => {
        const selected = strictness === o.value;
        return (
          <TouchableOpacity
            key={o.value}
            onPress={() => setStrictness(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            testID={o.testID}
          >
            <Text style={[styles.label, { color: selected ? colors.primary : colors.textSecondary }]}>{o.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const createStyles = () => ({
  row: { flexDirection: 'row' as const, gap: SPACING.md, marginVertical: SPACING.xs },
  label: { ...TYPOGRAPHY.body },
});
