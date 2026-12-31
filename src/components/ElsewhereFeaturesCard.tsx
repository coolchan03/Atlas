import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { currentTarget } from '../platform/featureSupport';
import { TARGET_NAMES, featuresElsewhere } from '../platform/elsewhere';
import { buildCapabilities } from '../services/buildCapabilities';

/** The features this version does not show at all, and the versions that have them. */
export function ElsewhereFeaturesCard() {
  const { colors } = useTheme();
  const target = currentTarget();
  // The engines only another platform's build carries (NPU, LiteRT and so on) belong in this list too.
  const engines = buildCapabilities().features.filter((f) => f.elsewhere)
    .map((f) => ({ operation: f.id, name: f.label, on: (f.on ?? []).map((t) => TARGET_NAMES[t]) }));
  return (
    <View style={styles.box} testID="elsewhere-features">
      <Text style={{ color: colors.text, ...TYPOGRAPHY.h3 }}>{`Not in the ${TARGET_NAMES[target]} version`}</Text>
      {[...featuresElsewhere(target), ...engines].map((f) => (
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
