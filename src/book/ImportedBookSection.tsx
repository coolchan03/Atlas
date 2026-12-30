/** A book written somewhere else: bring in its file, then send it through the critic, the writer and the editor. */
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '../components/Button';
import { SPACING, TYPOGRAPHY } from '../constants';
import { pickTextFiles } from '../documents/pickTextFile';
import { useTheme } from '../theme';
import { manuscriptFromFiles } from './bookSource';
import type { Manuscript } from './manuscript';

export const ImportedBookSection: React.FC<{ busy: boolean; onReview: (manuscript: Manuscript, finishAnyway: boolean) => void }> = ({ busy, onReview }) => {
  const { colors } = useTheme();
  const [book, setBook] = useState<Manuscript | null>(null);
  const [problem, setProblem] = useState('');

  const bringIn = async () => {
    setProblem('');
    try {
      const files = await pickTextFiles();
      if (files.length) setBook(manuscriptFromFiles(files));
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'That file could not be read.');
    }
  };
  const words = book ? book.paragraphs.reduce((sum, p) => sum + p.text.split(/\s+/).length, 0) : 0;

  return (
    <View style={styles.section} testID="book-import-section">
      <Text style={[styles.meta, { color: colors.textMuted }]}>A book you wrote somewhere else: choose one file with chapter headings, or one file for each chapter.</Text>
      <Button title={book ? 'Choose another book file' : 'Add a book you wrote'} variant="outline" size="small" disabled={busy} onPress={() => { void bringIn(); }} testID="book-import" />
      {!!problem && <Text style={[styles.meta, { color: colors.error }]} testID="book-import-problem">{problem}</Text>}
      {book && (
        <>
          <Text style={[styles.meta, { color: colors.text }]} testID="book-imported">{`${book.title}: ${book.chapters.length} chapter(s), ${words} words.`}</Text>
          <View style={styles.row}>
            <Button title="Critic, writer, editor" size="small" disabled={busy} onPress={() => onReview(book, false)} testID="book-import-review" />
            <Button title="Finish all three anyway" variant="outline" size="small" disabled={busy} onPress={() => onReview(book, true)} testID="book-import-force" />
          </View>
        </>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  section: { gap: SPACING.xs, paddingTop: SPACING.sm },
  meta: { ...TYPOGRAPHY.meta },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
});
