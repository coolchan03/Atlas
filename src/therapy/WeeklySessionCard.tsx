import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../theme/useTheme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { useTherapyStore } from '../stores/therapyStore';
import { progressLine, weeklySessionDue } from '../services/therapy/therapyMemory';
import { useProjectStore } from '../stores/projectStore';
import { startWeeklySession } from './startWeeklySession';

/** The weekly session prompt, and each core issue's week-by-week progress. Starting a session opens a counselor chat with the prompt. */
export function WeeklySessionCard() {
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const hasTherapyProject = useProjectStore(s => s.projects.some(p => p.kind === 'therapy'));
  const issues = useTherapyStore(s => s.issues);
  const lastStartedAt = useTherapyStore(s => s.lastStartedAt);
  const due = weeklySessionDue(lastStartedAt, Date.now());
  const start = () => {
    const started = startWeeklySession();
    if (started) navigation.navigate('Chat', { conversationId: started.conversationId, starter: started.starter });
  };
  // Therapy lives in the project of that kind. Without one, nothing about it shows.
  if (!hasTherapyProject) return null;
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="weekly-session">
      <Text style={[styles.title, { color: colors.text }]}>Weekly therapy session</Text>
      <Text style={[styles.note, { color: colors.textSecondary }]}>
        {due ? 'It is time for this week\'s session. The counselor starts from your core issues and last session notes.' : 'This week\'s session has started.'}
      </Text>
      <Button title={due ? 'Start this week\'s session' : 'Open the counselor'} onPress={start} testID="weekly-session-start" />
      {issues.map(i => <Text key={i.id} style={[styles.note, { color: colors.textSecondary }]} testID={`progress-${i.id}`}>{progressLine(i)}</Text>)}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3 },
  note: { ...TYPOGRAPHY.bodySmall },
});
