import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { modelFitPreview } from '../services/modelFitPreview';

const formatGB = (mb: number): string => `${(mb / 1024).toFixed(1)} GB`;

/** Shows whether a model file fits this device's memory budget, and a rough speed, above its download card. */
export function ModelFitNotice({ sizeBytes, totalRamMB }: { sizeBytes: number; totalRamMB: number }) {
  const { colors } = useTheme();
  // A file whose size is not known yet gets no verdict, not "needs 0.0 GB".
  if (!sizeBytes || sizeBytes < 0) return null;
  const fit = modelFitPreview(sizeBytes, totalRamMB);
  const warn = fit.overBudget;
  const tint = warn ? colors.warning : colors.textSecondary;
  const message = warn
    ? `Over this device's memory budget. It needs about ${formatGB(fit.modelMB)}, and the budget is ${formatGB(fit.budgetMB)}. It may fail to load or slow the device.`
    : `Fits this device. It needs about ${formatGB(fit.modelMB)} of a ${formatGB(fit.budgetMB)} budget. Roughly ${fit.roughTokensPerSecond} tok/s (estimate).`;
  return (
    <View style={[styles.row, { borderColor: tint, backgroundColor: colors.surface }]} testID={warn ? 'model-fit-warning' : 'model-fit-ok'} accessibilityRole="alert">
      <Icon name={warn ? 'alert-triangle' : 'check-circle'} size={16} color={tint} />
      <Text style={[styles.text, { color: tint }]}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, borderWidth: 1, borderRadius: 10, padding: SPACING.md, marginBottom: SPACING.sm },
  text: { ...TYPOGRAPHY.bodySmall, flex: 1 },
});
