import React, { useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme, useThemedStyles } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { answerPersonQuestion, usePersonQuestions } from '../services/tools/personTools';

/**
 * The question an assistant task is waiting on. The first pending question shows its options as buttons and a box for a
 * typed answer; answering resumes the task that asked. Nothing shows when no task is waiting.
 */
export const PersonQuestionCard: React.FC = () => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const questions = usePersonQuestions((s) => s.questions);
  const [typed, setTyped] = useState('');
  const current = questions[0];
  if (!current) return null;

  const answer = (text: string) => {
    if (answerPersonQuestion(current.id, text)) setTyped('');
  };

  return (
    <View style={styles.card} testID="person-question">
      <Text style={styles.question}>{current.question}</Text>
      {current.options.map((option) => (
        <TouchableOpacity key={option} onPress={() => answer(option)} style={styles.option} testID={`person-answer-${option}`} accessibilityRole="button" accessibilityLabel={option}>
          <Text style={styles.optionText}>{option}</Text>
        </TouchableOpacity>
      ))}
      <View style={styles.row}>
        <TextInput
          value={typed}
          onChangeText={setTyped}
          placeholder="Type your answer"
          placeholderTextColor={colors.textMuted}
          style={styles.input}
          accessibilityLabel="Type your answer"
          testID="person-answer-input"
        />
        <TouchableOpacity onPress={() => answer(typed)} style={styles.send} testID="person-answer-send" accessibilityRole="button" accessibilityLabel="Send your answer">
          <Text style={styles.optionText}>Send</Text>
        </TouchableOpacity>
      </View>
      {questions.length > 1 ? <Text style={styles.meta}>{`${questions.length - 1} more waiting`}</Text> : null}
    </View>
  );
};

const createStyles = (colors: import('../theme').ThemeColors) => ({
  card: { gap: SPACING.xs, padding: SPACING.md, margin: SPACING.md, borderRadius: 10, borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.surface },
  question: { ...TYPOGRAPHY.body, color: colors.text },
  option: { paddingVertical: SPACING.sm, paddingHorizontal: SPACING.md, borderRadius: 8, borderWidth: 1, borderColor: colors.border, minHeight: 44, justifyContent: 'center' as const },
  optionText: { ...TYPOGRAPHY.body, color: colors.text },
  row: { flexDirection: 'row' as const, gap: SPACING.sm, alignItems: 'center' as const },
  input: { flex: 1, ...TYPOGRAPHY.body, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACING.sm },
  send: { paddingVertical: SPACING.sm, paddingHorizontal: SPACING.md, borderRadius: 8, backgroundColor: colors.primary, minHeight: 44, justifyContent: 'center' as const },
  meta: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary },
});
