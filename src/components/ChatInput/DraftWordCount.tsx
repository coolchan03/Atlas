import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { wordCount } from '../../writing/wordBudget';

/** A draft this long shows its word count. */
const LONG_DRAFT_WORDS = 40;

export function DraftWordCount({ text }: { text: string }) {
  const { colors } = useTheme();
  const words = wordCount(text);
  if (words < LONG_DRAFT_WORDS) return null;
  return <Text style={[styles.count, { color: colors.textMuted }]} testID="composer-word-count">{words} words</Text>;
}

const styles = StyleSheet.create({
  count: { ...TYPOGRAPHY.meta, alignSelf: 'flex-end', paddingHorizontal: SPACING.lg },
});
