import React, { useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { Button } from '../components/Button';
import { buildLearningPath, type LearningPath } from './learningPath';

/** Builds a week-by-week learning path for a goal. The person lists the prerequisites; nothing is guessed. */
export const LearningPathScreen: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const [goal, setGoal] = useState('');
  const [weeks, setWeeks] = useState('6');
  const [hours, setHours] = useState('3');
  const [prereqs, setPrereqs] = useState('');
  const [path, setPath] = useState<LearningPath | null>(null);
  const [error, setError] = useState<string | null>(null);

  const build = () => {
    setError(null);
    try {
      const prerequisites = prereqs.split('\n').map((l) => l.trim()).filter(Boolean);
      setPath(buildLearningPath(goal, Number.parseInt(weeks, 10), { hoursPerWeek: Number.parseFloat(hours) || 3, prerequisites }));
    } catch (e) {
      setPath(null);
      setError(e instanceof Error ? e.message : 'The path could not be built.');
    }
  };

  return (
    <SafeAreaView style={styles.fill} edges={['top', 'bottom']}>
      <ScreenHeader title="Learning path" />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body} testID="learning-path-screen">
        <Text style={styles.label}>Goal</Text>
        <TextInput style={styles.input} value={goal} onChangeText={setGoal} placeholder="What do you want to learn?" testID="path-goal" />
        <Text style={styles.label}>Weeks</Text>
        <TextInput accessibilityLabel="Weeks" style={styles.input} value={weeks} onChangeText={setWeeks} keyboardType="number-pad" testID="path-weeks" />
        <Text style={styles.label}>Hours per week</Text>
        <TextInput accessibilityLabel="Hours per week" style={styles.input} value={hours} onChangeText={setHours} keyboardType="decimal-pad" testID="path-hours" />
        <Text style={styles.label}>Prerequisites, one per line</Text>
        <TextInput accessibilityLabel="Prerequisites, one per line" style={[styles.input, styles.multi]} value={prereqs} onChangeText={setPrereqs} multiline testID="path-prereqs" />
        <Button title="Build path" onPress={build} testID="path-build" />
        {error ? <Text style={styles.error} testID="path-error">{error}</Text> : null}
        {path ? (
          <View style={styles.section} testID="path-result">
            {path.prerequisites.length > 0 ? (
              <>
                <Text style={styles.title}>Start with</Text>
                {path.prerequisites.map((p) => <Text key={p} style={styles.text}>{`- ${p}`}</Text>)}
              </>
            ) : null}
            <Text style={styles.title}>Weeks</Text>
            {path.weeks.map((w) => (
              <Text key={w.week} style={styles.text} testID={`path-week-${w.week}`}>{`Week ${w.week}: ${w.focus} (${w.hours} h)`}</Text>
            ))}
            <Text style={styles.title}>Checkpoints</Text>
            {path.checkpoints.map((c) => <Text key={c.week} style={styles.text}>{c.check}</Text>)}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) => ({
  fill: { flex: 1, backgroundColor: colors.background },
  body: { padding: SPACING.lg, gap: SPACING.sm },
  label: { ...TYPOGRAPHY.label, color: colors.textMuted },
  input: { ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm },
  multi: { minHeight: 96, textAlignVertical: 'top' as const },
  section: { gap: SPACING.xs, marginTop: SPACING.md },
  title: { ...TYPOGRAPHY.h3, color: colors.text, marginTop: SPACING.sm },
  text: { ...TYPOGRAPHY.body, color: colors.textSecondary },
  error: { ...TYPOGRAPHY.body, color: colors.error },
});
