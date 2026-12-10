import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { findArithmeticMismatches } from '../../services/numberRecheck';

/** Shows, under a reply, each stated sum that does not add up when recomputed in code. Renders nothing when every sum is right. */
export const NumberRecheckNotice: React.FC<{ text: string }> = ({ text }) => {
  const { colors } = useTheme();
  const mismatches = useMemo(() => findArithmeticMismatches(text), [text]);
  if (!mismatches.length) return null;
  return (
    <View style={styles.box} testID="number-recheck-warning">
      {mismatches.map((m) => (
        <Text key={m.expression} style={[styles.text, { color: colors.error }]}>
          Recomputed: {m.expression.split('=')[0].trim()} = {m.computed}, not {m.stated}. Check the figure before you use it.
        </Text>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  box: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, gap: SPACING.xs },
  text: { ...TYPOGRAPHY.meta },
});
