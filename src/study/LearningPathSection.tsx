import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme';
import { Button } from '../components/Button';
import { SPACING, TYPOGRAPHY } from '../constants';
import { buildLearningPath, type LearningPath } from './learningPath';

/** Learning path on the learn screen: a goal and a number of weeks give a week-by-week plan with checkpoints. Built in code, shown as typed. */
export function LearningPathSection() {
  const { colors } = useTheme();
  const [goal, setGoal] = useState('');
  const [weeks, setWeeks] = useState('4');
  const [path, setPath] = useState<LearningPath | null>(null);
  const [error, setError] = useState('');

  const make = () => {
    try {
      setPath(buildLearningPath(goal, Number(weeks)));
      setError('');
    } catch (e) {
      setPath(null);
      setError((e as Error).message);
    }
  };

  return (
    <View style={styles.section} testID="learning-path">
      <Text style={[styles.label, { color: colors.text }]}>Learning path</Text>
      <TextInput
        value={goal} onChangeText={setGoal} accessibilityLabel="Learning goal" testID="path-goal"
        placeholder="What do you want to be able to do?" placeholderTextColor={colors.textMuted}
        style={[styles.input, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surface }]}
      />
      <View style={styles.row}>
        <TextInput
          value={weeks} onChangeText={setWeeks} keyboardType="number-pad" accessibilityLabel="Weeks" testID="path-weeks"
          style={[styles.input, styles.weeks, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surface }]}
        />
        <Text style={{ color: colors.textMuted }}>weeks</Text>
        <Button title="Make path" variant="outline" size="small" onPress={make} disabled={!goal.trim()} testID="path-make" />
      </View>
      {!!error && <Text style={[styles.note, { color: colors.error }]} testID="path-error">{error}</Text>}
      {path && (
        <View style={styles.section} testID="path-result">
          {path.weeks.map((w) => (
            <Text key={w.week} style={[styles.note, { color: colors.text }]} testID={`path-week-${w.week}`}>{`Week ${w.week}: ${w.focus} (${w.hours} h)`}</Text>
          ))}
          {path.checkpoints.map((c) => (
            <Text key={c.week} style={[styles.note, { color: colors.textSecondary }]}>{c.check}</Text>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.sm, paddingVertical: SPACING.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  label: { ...TYPOGRAPHY.body },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, ...TYPOGRAPHY.body },
  weeks: { minWidth: 56 },
  note: { ...TYPOGRAPHY.bodySmall },
});
