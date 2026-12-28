/** Author controls shown with a book run: counts, story facts, open threads, print preview and separate review reports. */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import {
  authorControlSummary, continuityOnlyFindings, criticReport,
  type AuthorBible, type ChapterLike, type CriticFindingLike,
} from './authorControls';

export const AuthorControlsPanel: React.FC<{
  chapters: ChapterLike[];
  bible: AuthorBible;
  findings?: CriticFindingLike[];
}> = ({ chapters, bible, findings = [] }) => {
  const { colors } = useTheme();
  const summary = authorControlSummary({ chapters, bible });
  const continuity = continuityOnlyFindings(findings);
  const other = findings.filter((f) => !continuity.includes(f));
  const characterText = summary.characters.filter((c) => c.mentions > 0)
    .map((c) => {
      const first = c.firstChapter ? `, first in ${c.firstChapter}` : '';
      return `${c.character} (${c.mentions}${first})`;
    }).join('; ');
  const timelineText = summary.timeline.filter((t) => t.entries.length)
    .map((t) => `${t.chapter}: ${t.entries.join(', ')}`).join(' · ');
  return (
    <View style={[styles.box, { borderTopColor: colors.border }]} testID="author-controls">
      <Text style={[styles.title, { color: colors.text }]}>Author controls</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]} testID="author-word-total">
        {summary.totalWords.toLocaleString()} words in {summary.wordCounts.length} chapter{summary.wordCounts.length === 1 ? '' : 's'} · print preview {summary.preview.pages} page{summary.preview.pages === 1 ? '' : 's'}
      </Text>
      {summary.wordCounts.slice(0, 6).map((c) => (
        <Text key={c.title} style={[styles.meta, { color: colors.textMuted }]}>{c.title}: {c.words.toLocaleString()} words</Text>
      ))}
      {summary.openThreads.length > 0 && (
        <Text style={[styles.meta, { color: colors.textSecondary }]} testID="author-open-threads">
          Open threads: {summary.openThreads.join('; ')}
        </Text>
      )}
      {!!characterText && (
        <Text style={[styles.meta, { color: colors.textSecondary }]} testID="author-characters">
          Characters: {characterText}
        </Text>
      )}
      {!!timelineText && (
        <Text style={[styles.meta, { color: colors.textSecondary }]} testID="author-timeline">
          Timeline: {timelineText}
        </Text>
      )}
      <Text style={[styles.meta, { color: colors.textSecondary }]} testID="author-continuity">
        {continuity.length ? `Continuity review: ${continuity.map((f) => f.problem).join('; ')}` : 'Continuity review: no continuity findings.'}
      </Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]} testID="author-critic">
        {criticReport(other)}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  box: { borderTopWidth: 1, marginTop: SPACING.sm, paddingTop: SPACING.sm, gap: 2 },
  title: { ...TYPOGRAPHY.bodySmall },
  meta: { ...TYPOGRAPHY.meta },
});
