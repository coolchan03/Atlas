import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppSheet } from './AppSheet';
import { CitationChips } from './CitationChips';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { whyAnswer, hasWhyAnswer } from '../study/whyReply';
import type { CheckedCitation } from '../study/citations';
import type { GenerationMeta } from '../types';

/** "Why this answer": the memories, sources, tools and settings that produced one reply. Opened from the reply's action menu. */
export const WhyAnswerSheet: React.FC<{ visible: boolean; onClose: () => void; meta?: Partial<GenerationMeta>; sources: CheckedCitation[] }> = ({ visible, onClose, meta, sources }) => {
  const { colors } = useTheme();
  const a = whyAnswer(meta, sources);
  const section = (title: string, children: React.ReactNode) => (
    <View style={styles.section}>
      <Text style={[styles.heading, { color: colors.textSecondary }]}>{title}</Text>
      {children}
    </View>
  );
  const line = (text: string, key?: string) => <Text key={key ?? text} style={[styles.body, { color: colors.text }]}>{text}</Text>;
  return (
    <AppSheet visible={visible} onClose={onClose} enableDynamicSizing title="Why this answer">
      <View testID="why-answer" style={styles.content}>
        {!hasWhyAnswer(a) && <Text testID="why-empty" style={[styles.body, { color: colors.textSecondary }]}>Nothing was recorded about what this reply was written from.</Text>}
        {!!a.model && section('Model', line(a.model))}
        {!!a.memories.length && section('Memories', a.memories.map((m) => line(m)))}
        {!!a.sources.length && section('Sources', <CitationChips cites={a.sources} testID="why-sources" />)}
        {!!a.tools.length && section('Tools it could use', line(a.tools.join(', ')))}
        {!!a.settings.length && section('Settings', a.settings.map((s) => line(s)))}
        {a.cutOff && <Text testID="why-cut-off" style={[styles.body, { color: colors.textSecondary }]}>The reply was cut off at the length limit.</Text>}
      </View>
    </AppSheet>
  );
};

const styles = StyleSheet.create({
  content: { paddingHorizontal: SPACING.md, paddingBottom: SPACING.lg, gap: SPACING.md },
  section: { gap: SPACING.xs },
  heading: { ...TYPOGRAPHY.bodySmall },
  body: { ...TYPOGRAPHY.body },
});
