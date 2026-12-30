import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { currentTarget } from '../platform/featureSupport';
import { TARGET_NAMES, featuresElsewhere } from '../platform/elsewhere';

/** The features this version does not show at all, and the versions that have them. */
export function ElsewhereFeaturesCard() {
  const { colors } = useTheme();
  const target = currentTarget();
  return (
    <View style={styles.box} testID="elsewhere-features">
      <Text style={{ color: colors.text, ...TYPOGRAPHY.h3 }}>{`Not in the ${TARGET_NAMES[target]} version`}</Text>
      {featuresElsewhere(target).map((f) => (
        <View key={f.operation} style={[styles.row, { borderColor: colors.border }]} testID={`elsewhere-${f.operation}`}>
          <Text style={{ color: colors.text, ...TYPOGRAPHY.body }}>{f.name}</Text>
          <Text style={{ color: colors.textSecondary, ...TYPOGRAPHY.bodySmall }}>{`Available on ${f.on.join(' and ')}`}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: SPACING.sm },
  row: { borderTopWidth: 1, paddingTop: SPACING.sm, gap: SPACING.xs },
});
