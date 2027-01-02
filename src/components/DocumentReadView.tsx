import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MarkdownText } from './MarkdownText';
import { useTheme } from '../theme';
import { TYPOGRAPHY, SPACING } from '../constants';
import { SIZES } from '../design/tokens';
import { useWideLayout } from '../hooks/useWideLayout';

const PAGE = 12000;
const PREVIEW_LIMIT = 40000;

/** The page (of PAGE characters) where a quoted passage starts, or -1 when the text does not contain it. Whitespace in the quote matches any whitespace. */
export function passagePage(text: string, quote: string): number {
  const words = quote.trim().split(/\s+/).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!words.length) return -1;
  const at = text.search(new RegExp(words.join('\\s+'), 'i'));
  return at < 0 ? -1 : Math.floor(at / PAGE);
}

/** A bounded offline rendering of extracted text. It is not a pixel-perfect Office/PDF viewer. `focus` is a quoted passage: the reader opens at its page and says whether it was found. */
export function DocumentReadView({ text, initialFormatted = false, focus }: { text: string; initialFormatted?: boolean; focus?: string }) {
  const { colors } = useTheme();
  const wide = useWideLayout(920);
  const [formatted, setFormatted] = useState(initialFormatted);
  const focusPage = focus ? passagePage(text, focus) : -1;
  const [page, setPage] = useState(Math.max(0, focusPage));
  const pages = Math.max(1, Math.ceil(text.length / PAGE));
  const current = Math.min(page, pages - 1);
  return <View style={[styles.container, wide.column]}>
    {!!focus && <Text testID="passage-notice" style={[styles.notice, { color: colors.textSecondary }]}>{focusPage >= 0 ? `Showing the passage the answer quoted, on page ${focusPage + 1} of ${pages}.` : 'The quoted passage is not in this text.'}</Text>}
    <View style={styles.actions}>
      <TouchableOpacity accessibilityRole="button" onPress={() => setFormatted(v => !v)} testID="document-preview-format" style={styles.action} accessibilityLabel={formatted ? "Switch to plain text" : "Switch to formatted preview"}>
        <Text style={{ color: colors.primary }}>{formatted ? 'Plain text' : 'Formatted preview'}</Text>
      </TouchableOpacity>
      {!formatted && pages > 1 && <>
        <TouchableOpacity disabled={current === 0} accessibilityRole="button" onPress={() => setPage(current - 1)} testID="document-preview-prev" style={styles.action} accessibilityLabel="Previous page">
          <Text style={{ color: current === 0 ? colors.textMuted : colors.primary }}>Previous</Text>
        </TouchableOpacity>
        <Text style={{ color: colors.textSecondary }}>{current + 1} / {pages}</Text>
        <TouchableOpacity disabled={current + 1 === pages} accessibilityRole="button" onPress={() => setPage(current + 1)} testID="document-preview-next" style={styles.action} accessibilityLabel="Next page">
          <Text style={{ color: current + 1 === pages ? colors.textMuted : colors.primary }}>Next</Text>
        </TouchableOpacity>
      </>}
    </View>
    {formatted && text.length > PREVIEW_LIMIT && <Text style={[styles.notice, { color: colors.textSecondary }]}>Formatted preview shows the first 40,000 characters. Switch to plain text to read the entire document.</Text>}
    <ScrollView style={styles.reader} contentContainerStyle={styles.readerContent} keyboardShouldPersistTaps="handled">
      {formatted ? <MarkdownText offlineOnly>{text.slice(0, PREVIEW_LIMIT)}</MarkdownText>
        : <Text selectable style={[styles.text, { color: colors.text }]}>{text.slice(current * PAGE, (current + 1) * PAGE)}</Text>}
    </ScrollView>
  </View>;
}
const styles = StyleSheet.create({
  container: { flex: 1, minHeight: 0 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: SPACING.sm, marginBottom: SPACING.sm },
  action: { minHeight: SIZES.touchTarget, minWidth: SIZES.touchTarget, paddingHorizontal: SPACING.xs, alignItems: 'center', justifyContent: 'center' },
  reader: { flex: 1 },
  readerContent: { paddingBottom: SPACING.lg },
  text: { ...TYPOGRAPHY.body, lineHeight: 20 },
  notice: { ...TYPOGRAPHY.meta, marginBottom: SPACING.sm },
});
