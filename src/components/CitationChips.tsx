import { logIgnored } from '../utils/logIgnored';
import React, { useState } from 'react';
import { Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { hostOf, type CheckedCitation } from '../study/citations';
const NONE = 'transparent';

const st = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', marginTop: SPACING.xs },
  chip: { borderWidth: 1, borderRadius: 14, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, marginRight: SPACING.sm, marginBottom: SPACING.xs },
  small: { ...TYPOGRAPHY.bodySmall }, detail: { marginTop: SPACING.xs, marginBottom: SPACING.sm }, link: { textDecorationLine: 'underline' }, top4: { marginTop: SPACING.xs },
});

/** Opens the document a source came from at the passage it quoted. */
const openPassage = (c: CheckedCitation) => {
  // Beside the chat on a tablet or unfolded foldable, full screen on a phone.
  try { require('../tablet/workspaceStore').openBeside('DocumentPreview', { filePath: c.file!.path, fileName: c.file!.name, fileSize: c.file!.size, quote: c.quote }, c.file!.name); }
  catch (skippedError) { /* navigation not ready */ logIgnored('CitationChips.tsx openPassage')(skippedError); }
};

const pageSuffix = (c: CheckedCitation) => (c.page ? ` p. ${c.page}` : '');
const label = (c: CheckedCitation, i: number) => `${i + 1} ${c.url ? hostOf(c.url) : c.title + pageSuffix(c)}`.slice(0, 34);

/** Numbered source chips. Tap one to see where it is from and the quote, and whether the quote was found in the source. */
export const CitationChips: React.FC<{ cites: CheckedCitation[]; testID?: string }> = ({ cites, testID }) => {
  const { colors } = useTheme();
  const [open, setOpen] = useState<number | null>(null);
  if (!cites.length) return null;
  const c = open === null ? undefined : cites[open];
  return (
    <View testID={testID ?? 'citation-chips'}>
      <View style={st.row}>
        {cites.map((x, i) => (
          <TouchableOpacity key={i} testID={`chip-${i}`} accessibilityRole="button" onPress={() => setOpen(open === i ? null : i)} style={[st.chip, { borderColor: x.verified ? colors.success : colors.border, backgroundColor: open === i ? colors.surfaceLight : NONE }]} accessibilityLabel={`Source ${label(x, i)}`}>
            <Text style={[st.small, { color: x.verified ? colors.success : colors.textSecondary }]}>{label(x, i)}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {cites.map((x, i) => !x.ignored ? null : (
        <Text key={`ignored-${i}`} testID="untrusted-ignored" style={[st.top4, { color: colors.textSecondary, fontSize: TYPOGRAPHY.metaSmall.fontSize }]}>
          {`Ignored in ${i + 1}: ${x.ignored} instruction-like sentence${x.ignored === 1 ? '' : 's'}. The text is read as content, not followed.`}
        </Text>
      ))}
      {c && (
        <View testID="chip-detail" style={st.detail}>
          <Text style={{ color: colors.text }}>{c.title}{c.page ? `, p. ${c.page}` : ''}{c.section ? `, ${c.section}` : ''}</Text>
          {!!c.quote && <Text style={[st.top4, { color: colors.textSecondary }]}>"{c.quote}"</Text>}
          <Text testID="chip-status" style={[st.small, st.top4, { color: c.verified ? colors.success : colors.textMuted }]}>
            {c.verified ? 'Quote found in the source.' : 'Not checked against the source: this is the text the source gave.'}
          </Text>
          {!!c.file && (
            <Text accessibilityRole="link" testID="chip-open-document" onPress={() => openPassage(c)} style={[st.top4, st.link, { color: colors.primary }]}>Open the document</Text>
          )}
          {!!c.url && <Text accessibilityRole="link" onPress={() => { void Linking.openURL(c.url!); }} style={[st.top4, st.link, { color: colors.primary }]}>{c.url}</Text>}
        </View>
      )}
    </View>
  );
};
