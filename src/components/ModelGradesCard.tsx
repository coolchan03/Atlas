import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { gradesForModel } from '../learning/examGrades';
import type { ExamResult } from '../learning/exams';

/** Exam pass rate of this model, as the answering model and as the judge. Shown on the model's screen. */
export const ModelGradesCard: React.FC<{ modelId: string; history: ExamResult[]; testID?: string }> = ({ modelId, history, testID = 'model-grades' }) => {
  const { colors } = useTheme();
  const rows = useMemo(() => gradesForModel(history, modelId), [history, modelId]);
  return (
    <View testID={testID} style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <Text style={[styles.heading, { color: colors.text }]}>Graded checks</Text>
      {rows.map((row) => (
        <Text key={row.role} testID={`${testID}-${row.role}`} style={[styles.row, { color: colors.textSecondary }]}>
          {row.label}: {row.rate === null ? 'no graded exam runs yet' : `${Math.round(row.rate * 100)}% right (${row.passed} of ${row.graded} questions)`}
        </Text>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: SPACING.md, padding: SPACING.md, gap: SPACING.xs },
  heading: { ...TYPOGRAPHY.body },
  row: { ...TYPOGRAPHY.bodySmall },
});
