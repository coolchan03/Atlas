/** Six-stage, phase-aware progress with last-activity and stalled notes (audit H08). Uses real job state only. */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import type { ProgressReport } from './progress';

export const PhaseProgress: React.FC<{ report: ProgressReport; testID?: string }> = ({ report, testID = 'phase' }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.wrap} testID={testID}>
      <Text style={[styles.phase, { color: colors.text }]} testID={`${testID}-current`}>{report.phaseLabel}</Text>
      <View style={styles.steps} accessibilityLabel={report.steps.map((step) => `${step.label}: ${step.state}`).join(', ')}>
        {report.steps.map((step) => (
          <View
            key={step.id}
            testID={`${testID}-step-${step.id}`}
            style={[styles.dot, {
              borderColor: step.state === 'pending' ? colors.border : colors.primary,
              backgroundColor: step.state === 'done' ? colors.primary : colors.background,
            }]}
          />
        ))}
      </View>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>Last change: {report.sinceLabel}. {report.lastActivityLabel}</Text>
      {report.stalled && !!report.stallNote && (
        <Text style={[styles.meta, { color: colors.error }]} testID={`${testID}-stalled`}>{report.stallNote}</Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: SPACING.xs },
  phase: { ...TYPOGRAPHY.bodySmall },
  steps: { flexDirection: 'row', gap: SPACING.xs, alignItems: 'center' },
  dot: { width: 9, height: 9, borderRadius: 5, borderWidth: 1 },
  meta: { ...TYPOGRAPHY.meta },
});
