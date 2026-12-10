import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useResumeResult } from './resumeTools';

/** Shows the last resume tool result under its tool call in chat. */
export function ResumeResultCard() {
  const { colors } = useTheme();
  const last = useResumeResult((s) => s.last);
  if (!last) return null;
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="resume-result">
      <Text style={[styles.title, { color: colors.text }]}>{last.title}</Text>
      {last.lines.map((line, i) => (
        <Text key={i} style={[styles.line, { color: colors.textSecondary }]}>{line}</Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, gap: SPACING.xs, marginTop: SPACING.xs },
  title: { ...TYPOGRAPHY.body },
  line: { ...TYPOGRAPHY.bodySmall },
});
