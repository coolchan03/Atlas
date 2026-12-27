import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { projectReadingQueue, type ProjectReading } from './projectReadingQueue';
import { readingDocId } from './readingItemId';
import { ReadingNoteForm } from './ReadingNoteForm';
import { useReadingQueue } from '../researchDraft/readingQueueStore';

/** One saved note as a line: page, quote, and the person's comment if there is one. */
function savedNoteText(n: { page: number | null; quote: string; comment: string }): string {
  const base = `p. ${n.page}: "${n.quote}"`;
  return n.comment ? `${base} - ${n.comment}` : base;
}

/** The project's reading queue, shown when the panel opens: how many documents wait to be read and which is next. */
export function ReadingQueuePanel({ projectId }: { projectId: string }) {
  const { colors } = useTheme();
  const [reading, setReading] = useState<ProjectReading | null>(null);
  const [error, setError] = useState('');
  const allNotes = useReadingQueue((s) => s.notes);
  const savedNotes = allNotes.filter((n) => n.projectId === projectId);

  useEffect(() => {
    let live = true;
    projectReadingQueue(projectId)
      .then((r) => { if (live) setReading(r); })
      .catch((e: Error) => { if (live) setError(e.message || 'The reading queue could not be loaded.'); });
    return () => { live = false; };
  }, [projectId]);

  if (error) return <Text style={[styles.note, { color: colors.error }]} testID="reading-queue-error">{error}</Text>;
  if (!reading) return null;
  const nextDocId = reading.next ? readingDocId(reading.next.id) : null;
  if (reading.queue.length === 0) {
    return <Text style={[styles.note, { color: colors.textSecondary }]} testID="reading-queue">No documents in this project are waiting to be read.</Text>;
  }
  return (
    <View style={styles.section} testID="reading-queue">
      <Text style={[styles.note, { color: colors.text }]} testID="reading-queue-count">
        {`${reading.queue.length} ${reading.queue.length === 1 ? 'document' : 'documents'} to read`}
      </Text>
      {reading.next && <Text style={[styles.note, { color: colors.textSecondary }]} testID="reading-queue-next">{`Next: ${reading.next.title}`}</Text>}
      {reading.next && nextDocId !== null && (
        <ReadingNoteForm itemId={reading.next.id} projectId={projectId} docId={nextDocId} title={reading.next.title} />
      )}
      {savedNotes.map((n) => (
        <Text key={n.id} style={[styles.note, { color: colors.text }]} testID="reading-note-saved">{savedNoteText(n)}</Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.xs, paddingVertical: SPACING.sm },
  note: { ...TYPOGRAPHY.bodySmall },
});
