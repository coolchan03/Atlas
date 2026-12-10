import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme';
import { Button } from '../components/Button';
import { SPACING, TYPOGRAPHY } from '../constants';
import { roleRunner } from './roleStore';

/** One waiting task: its question, and a box for the person's answer. Sending it puts the task back in line and runs the role on. */
export function RoleQuestionForm({ taskId, question }: { taskId: string; question: string }) {
  const { colors } = useTheme();
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');

  const send = async () => {
    setError('');
    try {
      await roleRunner.answer(taskId, answer);
      setAnswer('');
      void roleRunner.run();
    } catch (e) {
      setError((e as Error).message || 'The answer was not saved.');
    }
  };

  return (
    <View style={styles.section} testID={`role-question-${taskId}`}>
      <Text style={[styles.text, { color: colors.text }]}>{`${taskId} asks: ${question}`}</Text>
      <TextInput
        style={[styles.input, { color: colors.text, borderColor: colors.border }]}
        value={answer}
        onChangeText={setAnswer}
        placeholder="Your answer"
        placeholderTextColor={colors.textSecondary}
        testID={`role-answer-input-${taskId}`}
      />
      <Button title="Send answer" variant="outline" size="small" onPress={send} disabled={!answer.trim()} testID={`role-answer-send-${taskId}`} />
      {!!error && <Text style={[styles.text, { color: colors.error }]} testID={`role-answer-error-${taskId}`}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.xs, paddingTop: SPACING.xs },
  text: { ...TYPOGRAPHY.bodySmall },
  input: { borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, ...TYPOGRAPHY.bodySmall },
});
