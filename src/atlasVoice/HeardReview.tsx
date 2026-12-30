/** What the call heard, shown before it is sent: fix any wrong words, then send or drop it. */
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';

export const HeardReview: React.FC<{ text: string; onSend: (text: string) => void; onDiscard: () => void }> = ({ text, onSend, onDiscard }) => {
  const { colors } = useTheme();
  const [words, setWords] = useState(text);
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="voice-heard">
      <Text style={[styles.label, { color: colors.textMuted }]}>I HEARD</Text>
      <TextInput value={words} onChangeText={setWords} multiline accessibilityLabel="Words heard" testID="voice-heard-text" style={[styles.words, { color: colors.text }]} />
      <View style={styles.row}>
        <TouchableOpacity onPress={onDiscard} accessibilityRole="button" testID="voice-heard-discard" style={[styles.button, { borderColor: colors.border }]}>
          <Text style={[styles.buttonText, { color: colors.textSecondary }]}>Discard</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => onSend(words.trim())} disabled={!words.trim()} accessibilityRole="button" testID="voice-heard-send" style={[styles.button, { borderColor: colors.primary }]}>
          <Text style={[styles.buttonText, { color: colors.primary }]}>Send</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: SPACING.sm, padding: SPACING.md, gap: SPACING.sm, marginBottom: SPACING.md },
  label: { ...TYPOGRAPHY.meta },
  words: { ...TYPOGRAPHY.body, maxHeight: 120 },
  row: { flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm },
  button: { borderWidth: 1, borderRadius: SPACING.sm, paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm },
  buttonText: { ...TYPOGRAPHY.bodySmall },
});
