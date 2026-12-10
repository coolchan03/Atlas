import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { Button } from '../components/Button';
import { SPACING, TYPOGRAPHY } from '../constants';
import { runReaderCheck } from './readerCheck';

/** Reader check on a draft: a model reads it as a general reader and reports the paragraphs that lose them. The draft is not changed. */
export function ReaderCheckPanel({ text }: { text: string }) {
  const { colors } = useTheme();
  const [reply, setReply] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async () => {
    setBusy(true);
    setError('');
    try {
      setReply(await runReaderCheck(text));
    } catch (e) {
      setError((e as Error).message || 'The reader check did not run.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.section} testID="reader-check">
      <Text style={[styles.note, { color: colors.textSecondary }]}>
        A model reads the draft as one general reader and reports where they get confused, bored or lost, by paragraph. The draft is not changed.
      </Text>
      <Button title="Run reader check" variant="outline" size="small" onPress={run} loading={busy} disabled={busy || !text.trim()} testID="reader-check-run" />
      {busy && <ActivityIndicator color={colors.primary} />}
      {!!error && <Text style={[styles.note, { color: colors.error }]} testID="reader-check-error">{error}</Text>}
      {reply !== null && <Text style={[styles.note, { color: colors.text }]} testID="reader-check-result">{reply}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.sm, paddingVertical: SPACING.sm },
  note: { ...TYPOGRAPHY.bodySmall },
});
