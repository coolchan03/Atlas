import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MarkdownText } from './MarkdownText';
import { useTheme } from '../theme';
import { TYPOGRAPHY, SPACING } from '../constants';

const PAGE = 12000;
const PREVIEW_LIMIT = 40000;

/** A bounded offline rendering of extracted text. It is not a pixel-perfect Office/PDF viewer. */
export function DocumentReadView({ text, initialFormatted = false }: { text: string; initialFormatted?: boolean }) {
  const { colors } = useTheme();
  const [formatted, setFormatted] = useState(initialFormatted);
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(text.length / PAGE));
  const current = Math.min(page, pages - 1);
  return <View style={styles.container}>
    <View style={styles.actions}>
      <TouchableOpacity accessibilityRole="button" onPress={() => setFormatted(v => !v)} testID="document-preview-format">
        <Text style={{ color: colors.primary }}>{formatted ? 'Plain text' : 'Formatted preview'}</Text>
      </TouchableOpacity>
      {!formatted && pages > 1 && <>
        <TouchableOpacity disabled={current === 0} accessibilityRole="button" onPress={() => setPage(current - 1)} testID="document-preview-prev">
          <Text style={{ color: current === 0 ? colors.textMuted : colors.primary }}>Previous</Text>
        </TouchableOpacity>
        <Text style={{ color: colors.textSecondary }}>{current + 1} / {pages}</Text>
        <TouchableOpacity disabled={current + 1 === pages} accessibilityRole="button" onPress={() => setPage(current + 1)} testID="document-preview-next">
          <Text style={{ color: current + 1 === pages ? colors.textMuted : colors.primary }}>Next</Text>
        </TouchableOpacity>
      </>}
    </View>
    {formatted && text.length > PREVIEW_LIMIT && <Text style={[styles.notice, { color: colors.textSecondary }]}>Formatted preview shows the first 40,000 characters. Switch to plain text to read the entire document.</Text>}
    <ScrollView style={styles.reader} keyboardShouldPersistTaps="handled">
      {formatted ? <MarkdownText offlineOnly>{text.slice(0, PREVIEW_LIMIT)}</MarkdownText>
        : <Text selectable style={[styles.text, { color: colors.text }]}>{text.slice(current * PAGE, (current + 1) * PAGE)}</Text>}
    </ScrollView>
  </View>;
}
const styles = StyleSheet.create({
  container: { flex: 1, minHeight: 0 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: SPACING.md, marginBottom: SPACING.sm },
  reader: { flex: 1 },
  text: { ...TYPOGRAPHY.body, lineHeight: 20 },
  notice: { ...TYPOGRAPHY.meta, marginBottom: SPACING.sm },
});
