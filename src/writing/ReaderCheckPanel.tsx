import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme';
import { Button } from '../components/Button';
import { SPACING, TYPOGRAPHY } from '../constants';
import { runReaderCheck, DEFAULT_READER } from './readerCheck';
import type { ReaderProfile } from '../researchDraft/readerRole';

/**
 * Reader check on a draft: a model reads it as the reader the person describes and reports the paragraphs that lose them.
 * The fields start empty and fall back to the general reader. The draft is not changed.
 */
export function ReaderCheckPanel({ text }: { text: string }) {
  const { colors } = useTheme();
  const [name, setName] = useState('');
  const [background, setBackground] = useState('');
  const [goal, setGoal] = useState('');
  const [reply, setReply] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const reader = (): ReaderProfile => ({
    name: name.trim() || DEFAULT_READER.name,
    background: background.trim() || DEFAULT_READER.background,
    goal: goal.trim() || DEFAULT_READER.goal,
  });

  const run = async () => {
    setBusy(true);
    setError('');
    try {
      setReply(await runReaderCheck(text, reader()));
    } catch (e) {
      setError((e as Error).message || 'The reader check did not run.');
    } finally {
      setBusy(false);
    }
  };

  const field = (f: { label: string; value: string; onChange: (v: string) => void; testID: string }) => (
    <View style={styles.field}>
      <Text style={[styles.note, { color: colors.textSecondary }]}>{f.label}</Text>
      <TextInput accessibilityLabel={f.label}
        style={[styles.input, { color: colors.text, borderColor: colors.border }]}
        value={f.value}
        onChangeText={f.onChange}
        placeholderTextColor={colors.textSecondary}
        testID={f.testID}
      />
    </View>
  );

  return (
    <View style={styles.section} testID="reader-check">
      <Text style={[styles.note, { color: colors.textSecondary }]}>
        Describe who reads it. A model reads the draft as that reader and reports where they get confused, bored or lost, by paragraph. The draft is not changed.
      </Text>
      {field({ label: 'Reader', value: name, onChange: setName, testID: 'reader-check-name' })}
      {field({ label: 'What they already know', value: background, onChange: setBackground, testID: 'reader-check-background' })}
      {field({ label: 'Why they are reading', value: goal, onChange: setGoal, testID: 'reader-check-goal' })}
      <Button title="Run reader check" variant="outline" size="small" onPress={run} loading={busy} disabled={busy || !text.trim()} testID="reader-check-run" />
      {busy && <ActivityIndicator color={colors.primary} />}
      {!!error && <Text style={[styles.note, { color: colors.error }]} testID="reader-check-error">{error}</Text>}
      {reply !== null && <Text style={[styles.note, { color: colors.text }]} testID="reader-check-result">{reply}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.sm, paddingVertical: SPACING.sm },
  field: { gap: SPACING.xs },
  input: { borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, ...TYPOGRAPHY.bodySmall },
  note: { ...TYPOGRAPHY.bodySmall },
});
