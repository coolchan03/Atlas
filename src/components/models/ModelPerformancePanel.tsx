/**
 * Measured model performance on the Models hub Performance tab (audit AG-023). Shows only numbers that were
 * actually recorded in this session; unknown timings, memory, throttling, backend and task success are named
 * as unknown or not reported. No claim is inferred from a model file name.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import {
  formatModelPerformanceLines, subscribeModelPerformance, summarizeModelPerformance, type ModelPerformanceSummary,
} from '../../services/modelPerformance';

export const ModelPerformancePanel: React.FC = () => {
  const { colors } = useTheme();
  const [summary, setSummary] = useState<ModelPerformanceSummary>(() => summarizeModelPerformance());
  useEffect(() => subscribeModelPerformance(() => setSummary(summarizeModelPerformance())), []);
  const lines = formatModelPerformanceLines(summary);
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="model-performance-panel">
      <View style={styles.head}>
        <Icon name="activity" size={16} color={colors.primary} />
        <Text style={[styles.title, { color: colors.text }]}>Measured on this device</Text>
      </View>
      <Text style={[styles.note, { color: colors.textSecondary }]}>
        Only timings, memory and backend values reported by the runtime are shown. Unknown values stay unknown. Nothing is inferred from a model file name. Real task success appears after 20 recorded outcomes.
      </Text>
      {lines.map((line) => (
        <Text key={line} style={[styles.line, { color: colors.text }]} testID="model-performance-line">{line}</Text>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, gap: SPACING.xs },
  head: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs },
  title: { ...TYPOGRAPHY.body },
  note: { ...TYPOGRAPHY.bodySmall },
  line: { ...TYPOGRAPHY.bodySmall },
});
