import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme';
import { Button } from '../components/Button';
import { SPACING, TYPOGRAPHY } from '../constants';
import { checkDocumentNotes } from '../reading/noteCheck';
import { ragDatabase } from '../services/rag/database';
import { useReadingQueue } from '../researchDraft/readingQueueStore';

/** Adds a reading note to the next document: the page, the quote from that page, and the note. The note is kept only if the quote is on that page. */
export function ReadingNoteForm({ itemId, projectId, docId, title }: { itemId: string; projectId: string; docId: number; title: string }) {
  const { colors } = useTheme();
  const [page, setPage] = useState('');
  const [quote, setQuote] = useState('');
  const [note, setNote] = useState('');
  const [result, setResult] = useState('');

  const check = async () => {
    const doc = ragDatabase.getDocumentById(docId);
    if (!doc) { setResult('This document is no longer in the project.'); return; }
    const pageNo = Number(page);
    const r = await checkDocumentNotes(doc.path, [{ page: pageNo, quote, note }]);
    if (r.kept.length) {
      const count = useReadingQueue.getState().notes.filter((n) => n.itemId === itemId).length;
      useReadingQueue.getState().addNote({ id: `${itemId}:${count}`, projectId, itemId, title, page: pageNo, quote: quote.trim(), comment: note.trim(), quoteFound: true });
      setResult(`Kept on page ${pageNo}.`);
      setQuote('');
      setNote('');
      return;
    }
    setResult(r.hasPages
      ? `Not kept: the quote is not on page ${pageNo}, or the note is empty.`
      : `Not kept: this document has no readable pages.`);
  };

  return (
    <View style={styles.section} testID="reading-note-form">
      <Text style={[styles.note, { color: colors.textSecondary }]}>{`Add a note on ${title}. It is kept only if the quote is on that page.`}</Text>
      <TextInput style={[styles.input, { color: colors.text, borderColor: colors.border }]} value={page} onChangeText={setPage} keyboardType="number-pad" placeholder="Page" placeholderTextColor={colors.textSecondary} testID="reading-note-page" />
      <TextInput style={[styles.input, { color: colors.text, borderColor: colors.border }]} value={quote} onChangeText={setQuote} placeholder="Quote from the page" placeholderTextColor={colors.textSecondary} testID="reading-note-quote" />
      <TextInput style={[styles.input, { color: colors.text, borderColor: colors.border }]} value={note} onChangeText={setNote} placeholder="Your note" placeholderTextColor={colors.textSecondary} testID="reading-note-text" />
      <Button title="Check note" variant="outline" size="small" onPress={check} disabled={!page.trim() || !quote.trim()} testID="reading-note-check" />
      {!!result && <Text style={[styles.note, { color: colors.text }]} testID="reading-note-result">{result}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.xs, paddingVertical: SPACING.xs },
  input: { borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, ...TYPOGRAPHY.bodySmall },
  note: { ...TYPOGRAPHY.bodySmall },
});
