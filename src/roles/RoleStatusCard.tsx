import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { roleStatusText, useRoleStatus } from './roleTools';
import { RoleQuestionForm } from './RoleQuestionForm';
import { waitingQuestions } from '../tasks/handoff';

/** Shows the current role's status under a role tool call in chat. The text is the same one the model reads. */
export function RoleStatusCard() {
  const { colors } = useTheme();
  const state = useRoleStatus();
  if (!state) return null;
  const [title, ...lines] = roleStatusText(state).split('\n');
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="role-status">
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      {lines.map((line, i) => (
        <Text key={i} style={[styles.line, { color: colors.textSecondary }]}>{line}</Text>
      ))}
      {waitingQuestions(state.queue).map((q) => (
        <RoleQuestionForm key={q.id} taskId={q.id} question={q.question} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, gap: SPACING.xs, marginTop: SPACING.xs },
  title: { ...TYPOGRAPHY.body },
  line: { ...TYPOGRAPHY.bodySmall },
});
