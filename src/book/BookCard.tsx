import React, { useState } from 'react';
import { StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { EmptyState } from '../components/EmptyState';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useTheme } from '../theme';
import { useProjectStore } from '../stores/projectStore';
import { pauseBook, runBook, useBookRuns, type BookRun } from './bookRun';
import { startBook } from '../writing/projectActions';
import { ancestorsOf } from '../stores/projectTree';
import { BOOK_LENGTHS, PUBLISHED_DOC, STAGES, bookLengthSpec, type BookLength } from './stages';
import { AuthorControlsPanel } from './AuthorControlsPanel';
import { findingsFromReview, hintsFromStoryBible } from './authorControls';
import { exportBookFile, type BookFileFormat } from './bookFormatExport';
import { reviewExistingBook } from './existingBookReview';
import { ImportedBookSection } from './ImportedBookSection';
import type { Manuscript } from './manuscript';
import { confirmRemove } from '../utils/confirmRemove';

const textList = (value: unknown): string[] => (Array.isArray(value) ? value.map((v) => String(v ?? '')) : typeof value === 'string' ? [value] : []);

/** The line that says where a book is: its stage and chapter, or that it is finished. */
export function bookProgress(run: BookRun): string {
  if (run.status === 'done') return `Finished. The final text is the project document "${PUBLISHED_DOC}".`;
  const stage = STAGES[Math.min(run.stage, STAGES.length - 1)];
  const chapter = stage.perChapter && run.chapters.length ? `, chapter ${run.unit + 1} of ${run.chapters.length}` : '';
  return `Stage ${run.stage + 1} of ${STAGES.length}: ${stage.title}${chapter}`;
}

/** The project's name with the folders around it, so a book kept inside the writing folder reads as "Writing / My novel". */
const projectPath = (projects: { id: string; name: string; parentId?: string }[], id: string): string =>
  [...ancestorsOf(projects, id).reverse(), id].map((i) => projects.find((p) => p.id === i)?.name ?? '').filter(Boolean).join(' / ');

const STATUS_TEXT: Record<BookRun['status'], string> = { ready: 'Ready', running: 'Writing', paused: 'Paused', done: 'Done', failed: 'Stopped with an error' };

/** Writes a whole book from an idea: bible, outline, three drafts, the final copy, then two rounds of editor review and revision. Each stage is saved as a project document. */
export function BookCard() {
  const { colors } = useTheme();
  const runs = useBookRuns((s) => s.runs);
  const projects = useProjectStore((s) => s.projects);
  const [title, setTitle] = useState('');
  const [idea, setIdea] = useState('');
  const [useNotes, setUseNotes] = useState(true);
  const [length, setLength] = useState<BookLength>('novel');
  const [projectId, setProjectId] = useState('');
  const chosen = projectId || projects[0]?.id || '';
  const [notice, setNotice] = useState('');
  const [action, setAction] = useState('');
  const [actionNotice, setActionNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const busy = !!action;
  const chosenName = chosen ? projectPath(projects, chosen) : 'no project';
  const exportExisting = async (format: BookFileFormat, runId?: string, targetProjectId = chosen) => {
    if (!targetProjectId || busy) return;
    const key = `${runId ?? targetProjectId}:${format}`;
    setAction(key); setActionNotice(null);
    try {
      const result = await exportBookFile({ projectId: targetProjectId, runId, format });
      setActionNotice({ text: result.message, error: !result.ok });
    } catch (e) {
      setActionNotice({ text: e instanceof Error ? e.message : 'Could not export the book.', error: true });
    } finally { setAction(''); }
  };
  const reviewBook = async (runId?: string, targetProjectId = chosen, how: { manuscript?: Manuscript; finishAnyway?: boolean } = {}) => {
    if (!targetProjectId || busy) return;
    const key = `review:${runId ?? targetProjectId}`;
    setAction(key); setActionNotice({ text: 'Reviewing the book: reading it with the critic, then the writer and final editor.' });
    try {
      const result = await reviewExistingBook({
        projectId: targetProjectId, runId, ...how,
        onProgress: (_stage, detail) => setActionNotice({ text: detail }),
      });
      setActionNotice({ text: result.message, error: !result.ok });
    } catch (e) {
      setActionNotice({ text: e instanceof Error ? e.message : 'Could not review the book.', error: true });
    } finally { setAction(''); }
  };
  const create = async () => {
    if (!chosen) return;
    setNotice('');
    try {
      // One path for every start: a typed idea, or with none, the project's chats and files. It also refuses a second book for a project that already has one.
      const started = await startBook(chosen, { title: title.trim() || undefined, idea: idea.trim() || undefined, useNotes, length });
      setNotice(started.message);
      if (started.runId) { setTitle(''); setIdea(''); }
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'The book could not be started.');
    }
  };
  const input = [styles.input, { borderColor: colors.border, color: colors.text }];
  return (
    <Card style={styles.card} testID="book-card">
      <Text style={[styles.title, { color: colors.text }]}>Write a book</Text>
      <Text style={[styles.meta, { color: colors.textMuted }]}>
        If the project already has a story bible with content, Shelly starts from it and goes straight to the outline. Otherwise she writes the story bible first from the idea, or from what you talked about in the project chats, then the outline, three drafts and the final copy, then an editor reviews and revises it twice. Every stage is saved as a document in the project, so you can read and edit it before the next one runs. It can also run as a step of the overnight plan.
      </Text>
      <TextInput value={title} onChangeText={setTitle} placeholder="Title" placeholderTextColor={colors.textMuted} style={input} testID="book-title" />
      <TextInput value={idea} onChangeText={setIdea} placeholder="The idea for the book" placeholderTextColor={colors.textMuted} multiline style={input} testID="book-idea" />
      <Text style={[styles.meta, { color: colors.textSecondary }]}>How long should the story be?</Text>
      <View style={styles.row}>
        {BOOK_LENGTHS.map((option) => (
          <Button key={option.id} title={option.label} variant={length === option.id ? 'primary' : 'outline'} size="small"
            onPress={() => setLength(option.id)} testID={`book-length-${option.id}`} />
        ))}
      </View>
      <Text style={[styles.meta, { color: colors.textMuted }]} testID="book-length-hint">
        {`${bookLengthSpec(length).label}: ${bookLengthSpec(length).wordsLabel}, ${bookLengthSpec(length).minChapters} to ${bookLengthSpec(length).maxChapters} chapters.`}
      </Text>
      <View style={styles.switchRow}>
        <Switch value={useNotes} onValueChange={setUseNotes} testID="book-use-notes" accessibilityLabel="Use my notes"
          trackColor={{ false: colors.border, true: colors.primary }} thumbColor={useNotes ? colors.primary : colors.textMuted} />
        <Text style={[styles.meta, styles.switchText, { color: colors.textSecondary }]}>Use my notes: your journal pages, and the project's documents when you type an idea</Text>
      </View>
      {projects.length ? (
        <View style={styles.row}>
          {projects.map((p) => (
            <Button key={p.id} title={projectPath(projects, p.id)} variant={p.id === chosen ? 'primary' : 'outline'} size="small" onPress={() => setProjectId(p.id)} testID={`book-project-${p.id}`} />
          ))}
        </View>
      ) : <EmptyState icon="folder" title="No project yet" body="Make a project first. The book's documents are saved in it." testID="book-no-project" />}
      {!!notice && <Text style={[styles.meta, { color: colors.error }]} testID="book-notice">{notice}</Text>}
      <Button title="Add the book" onPress={create} disabled={!chosen} testID="book-add" />
      {runs.map((r) => {
        const run = r as any;
        const texts = run.texts ?? {};
        const chapterTitles = Array.isArray(run.chapters) ? run.chapters : [];
        const revision = textList(texts.revision2);
        const draft = textList(texts.draft4);
        const chapters = chapterTitles
          .map((chapterTitle: string, i: number) => ({ title: String(chapterTitle || `Chapter ${i + 1}`), text: String((revision[i] ?? draft[i] ?? '').trim()) }))
          .filter((c: { text: string }) => c.text.length > 0);
        const bible = hintsFromStoryBible(textList(texts.bible).join('\n'));
        const findings = findingsFromReview([...textList(texts.review2), ...textList(texts.review1)].join('\n'));
        const runReady = r.status !== 'ready' && r.status !== 'running';
        return (
          <View key={r.id} style={styles.run} testID={`book-run-${r.id}`}>
            <Text style={[styles.runTitle, { color: colors.text }]}>{r.title}: {STATUS_TEXT[r.status]}</Text>
            <Text style={[styles.meta, { color: colors.textMuted }]} testID={`book-run-length-${r.id}`}>
              {`${bookLengthSpec(r.length).label}: ${bookLengthSpec(r.length).wordsLabel}, ${bookLengthSpec(r.length).minChapters} to ${bookLengthSpec(r.length).maxChapters} chapters.`}
            </Text>
            <Text style={[styles.meta, { color: colors.textMuted }]}>{bookProgress(r)}</Text>
            {!!r.error && <Text style={[styles.meta, { color: colors.error }]} testID={`book-error-${r.id}`}>{r.error}</Text>}
            {chapters.length > 0 && <AuthorControlsPanel chapters={chapters} bible={bible} findings={findings} />}
            <View style={styles.row}>
              {r.status === 'running'
                ? <Button title="Pause" variant="outline" size="small" onPress={() => pauseBook(r.id)} testID={`book-pause-${r.id}`} />
                : r.status !== 'done' && <Button title={r.status === 'ready' ? 'Start writing' : 'Carry on'} size="small" onPress={() => { void runBook(r.id); }} testID={`book-run-now-${r.id}`} />}
              <Button title="Remove" variant="outline" size="small" disabled={r.status === 'running'} onPress={() => confirmRemove('this book run', () => useBookRuns.getState().remove(r.id))} testID={`book-remove-${r.id}`} />
            </View>
            <View style={styles.row} testID={`book-formats-${r.id}`}>
              <Button title={action === `${r.id}:pdf` ? 'Making PDF' : 'PDF'} variant="outline" size="small" disabled={busy || !runReady}
                onPress={() => { void exportExisting('pdf', r.id, r.projectId); }} testID={`book-export-pdf-${r.id}`} />
              <Button title={action === `${r.id}:epub` ? 'Making EPUB' : 'EPUB'} variant="outline" size="small" disabled={busy || !runReady}
                onPress={() => { void exportExisting('epub', r.id, r.projectId); }} testID={`book-export-epub-${r.id}`} />
              <Button title={action === `review:${r.id}` ? 'Reviewing' : 'Review writing'} variant="outline" size="small" disabled={busy || !runReady}
                onPress={() => { void reviewBook(r.id, r.projectId); }} testID={`book-review-${r.id}`} />
            </View>
            {!runReady && <Text style={[styles.meta, { color: colors.textMuted }]} testID={`book-export-hint-${r.id}`}>PDF, EPUB and review become available when the run has written text and is not still writing.</Text>}
          </View>
        );
      })}
      {!!chosen && (
        <View style={styles.run} testID="book-existing">
          <Text style={[styles.runTitle, { color: colors.text }]}>Old and existing books</Text>
          <Text style={[styles.meta, { color: colors.textMuted }]}>
            {`Export the book already in ${chosenName} as a proper PDF or EPUB, or review its writing with the critic, writer and final editor. Your existing files are not changed.`}
          </Text>
          <View style={styles.row}>
            <Button title={action === `${chosen}:pdf` ? 'Making PDF' : 'Export PDF'} variant="outline" size="small" disabled={busy}
              onPress={() => { void exportExisting('pdf'); }} testID="book-existing-export-pdf" />
            <Button title={action === `${chosen}:epub` ? 'Making EPUB' : 'Export EPUB'} variant="outline" size="small" disabled={busy}
              onPress={() => { void exportExisting('epub'); }} testID="book-existing-export-epub" />
            <Button title={action === `review:${chosen}` ? 'Reviewing' : 'Review writing'} variant="outline" size="small" disabled={busy}
              onPress={() => { void reviewBook(); }} testID="book-existing-review" />
            <Button title="Finish all three anyway" variant="outline" size="small" disabled={busy}
              onPress={() => { void reviewBook(undefined, chosen, { finishAnyway: true }); }} testID="book-existing-force" />
          </View>
          <Text style={[styles.meta, { color: colors.textMuted }]} testID="book-existing-hint">
            An approved review is saved as "Book - Reviewed.md" and the report as "Book - Review report.md". A review with open items saves a "Book - Revised draft.md" instead and never replaces the reviewed copy. A review that stopped carries on from where it got to. "Finish all three anyway" runs to the end even if the model cannot manage some parts, and the report says which.
          </Text>
          <ImportedBookSection busy={busy} onReview={(manuscript, finishAnyway) => { void reviewBook(undefined, chosen, { manuscript, finishAnyway }); }} />
        </View>
      )}
      {!!actionNotice && (
        <Text style={[styles.meta, { color: actionNotice.error ? colors.error : colors.textSecondary }]} testID="book-action-notice">
          {actionNotice.text}
        </Text>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3 },
  meta: { ...TYPOGRAPHY.meta },
  input: { borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, ...TYPOGRAPHY.bodySmall },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  switchText: { flex: 1 },
  run: { gap: SPACING.xs, paddingTop: SPACING.sm },
  runTitle: { ...TYPOGRAPHY.bodySmall },
});
