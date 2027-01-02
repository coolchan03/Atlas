/** Asks the loaded model about the live sensor readings, using the recent readings as context. */
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, TextInput, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { Button } from '../components/Button';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import {
  buildSensorAskPrompt, describeSensorAskContext, type SensorAskContext,
} from './sensorAsk';

function cleanReply(raw: unknown): string {
  return String(raw ?? '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<think>[\s\S]*$/gi, '')
    .trim()
    .slice(0, 4000);
}

export const SensorAskCard: React.FC<{ context: SensorAskContext }> = ({ context }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const run = useRef(0);
  useEffect(() => () => { run.current += 1; }, []);

  const ask = async () => {
    if (asking || !context.hasData) return;
    const mine = run.current + 1;
    run.current = mine;
    setAsking(true);
    setAnswer('');
    setError('');
    try {
      const prompt = buildSensorAskPrompt(question, context.text);
      const reply = await (require('../study/engine') as typeof import('../study/engine')).askModel(prompt.system, prompt.user);
      if (mine !== run.current) return;
      const cleaned = cleanReply(reply);
      if (!cleaned) {
        setError('The model returned an empty answer. Try asking a more specific question.');
        return;
      }
      setAnswer(cleaned);
    } catch (caught) {
      if (mine !== run.current) return;
      const reason = String((caught as Error)?.message || caught).slice(0, 300);
      setError(`${reason || 'The model could not answer.'} Make sure a text model is loaded in Models, then try again.`);
    } finally {
      if (mine === run.current) setAsking(false);
    }
  };

  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="sensor-ask">
      <View style={styles.head}>
        <Icon name="message-square" size={16} color={colors.primary} />
        <Text style={[styles.title, { color: colors.text }]}>Ask about these sensors</Text>
      </View>
      <Text style={[styles.meta, { color: colors.textSecondary }]} testID="sensor-ask-summary">{describeSensorAskContext(context)}</Text>
      <TextInput
        value={question}
        onChangeText={setQuestion}
        placeholder="What do you notice? (optional)"
        placeholderTextColor={colors.textMuted}
        style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
        accessibilityLabel="Question about your sensors"
        testID="sensor-ask-question"
        editable={!asking}
        returnKeyType="send"
        onSubmitEditing={() => { void ask(); }}
      />
      {!context.hasData && (
        <Text style={[styles.meta, { color: colors.textSecondary }]} testID="sensor-ask-unavailable">
          Waiting for sensor readings. You can ask as soon as a sensor, GPS or the battery reports.
        </Text>
      )}
      <Button title="Ask the model" onPress={() => { void ask(); }} disabled={!context.hasData || asking} loading={asking} testID="sensor-ask-button" />
      {asking && (
        <View style={styles.row} testID="sensor-ask-working">
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={[styles.meta, { color: colors.textSecondary }]}>Reading your sensor data…</Text>
        </View>
      )}
      {!!error && (
        <Text style={[styles.error, { color: colors.error }]} accessibilityRole="alert" testID="sensor-ask-error">{error}</Text>
      )}
      {!!answer && (
        <View style={[styles.answer, { borderColor: colors.border, backgroundColor: colors.background }]} testID="sensor-ask-answer-card">
          <Text style={[styles.answerText, { color: colors.text }]} testID="sensor-ask-answer">{answer}</Text>
        </View>
      )}
    </View>
  );
};

const createStyles = (_colors: ThemeColors, _shadows: ThemeShadows) => ({
  card: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, gap: SPACING.sm },
  head: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3, fontWeight: '400' as const, flex: 1 },
  meta: { ...TYPOGRAPHY.bodySmall },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: 8, padding: SPACING.sm, minHeight: 48 },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm },
  error: { ...TYPOGRAPHY.bodySmall },
  answer: { borderWidth: 1, borderRadius: 8, padding: SPACING.md },
  answerText: { ...TYPOGRAPHY.body },
});
