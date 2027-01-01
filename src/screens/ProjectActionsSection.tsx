import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { AppSheet } from '../components/AppSheet';
import { elaborateProject, startWritingBook, summarizeProject } from '../writing/projectActions';
import { bookStats, type BookModel } from '../writing/bookExport';
import { exportProjectBookWithStatus, projectBookModel, type BookExportFormat } from '../writing/bookExportActions';
import { openResumedCoding } from '../coding/resumeCodingProject';
import { useProjectStore } from '../stores/projectStore';

interface Props { projectId: string }

type Action = 'summary' | 'book' | 'elaborate' | 'resume';

const BOOK_FORMATS: ReadonlyArray<{ id: BookExportFormat; label: string }> = [
  { id: 'pdf', label: 'PDF' },
  { id: 'docx', label: 'Word' },
  { id: 'md', label: 'Markdown' },
  { id: 'txt', label: 'Text' },
];

/** Starts a coding chat that picks the unfinished project back up, with what it found already typed in the message box. */
async function resume(projectId: string): Promise<string> {
  const name = useProjectStore.getState().projects.find((p) => p.id === projectId)?.name ?? 'this project';
  return openResumedCoding(projectId, name);
}

/** A short plain-text excerpt of a chapter for the preview sheet. */
function chapterExcerpt(markdown: string): string {
  const plain = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !/^#{1,6}\s/.test(line))
    .join(' ')
    .replace(/[*_`~]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > 140 ? `${plain.slice(0, 137).trimEnd()}...` : plain;
}

/** Things to do with what is in this project or folder: summarise, write a book, preview or export a book, or elaborate. */
export const ProjectActionsSection: React.FC<Props> = ({ projectId }) => {
  const { colors } = useTheme();
  const kind = useProjectStore((s) => s.projects.find((p) => p.id === projectId)?.kind);
  const [busy, setBusy] = useState<Action | null>(null);
  const [exporting, setExporting] = useState<BookExportFormat | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [preview, setPreview] = useState<BookModel | null>(null);
  const [result, setResult] = useState('');

  const run = async (action: Action) => {
    if (busy || exporting || previewLoading) return;
    setBusy(action); setResult('');
    try {
      if (action === 'summary') setResult(await summarizeProject(projectId));
      else if (action === 'elaborate') setResult(await elaborateProject(projectId));
      else if (action === 'resume') setResult(await resume(projectId));
      else setResult(await startWritingBook(projectId));
    } catch (e) {
      setResult(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  };

  const exportBook = async (format: BookExportFormat) => {
    if (busy || exporting || previewLoading) return;
    setExporting(format); setResult('');
    try {
      const saved = await exportProjectBookWithStatus(projectId, format);
      if (saved.fileName) setResult(`Saved "${saved.fileName}" as a book. ${saved.label} ${saved.notice}`);
    } catch (e) {
      setResult(e instanceof Error ? e.message : 'Could not export the book.');
    } finally {
      setExporting(null);
    }
  };

  const previewBook = async () => {
    if (busy || exporting || previewLoading) return;
    setPreviewLoading(true); setResult('');
    try {
      setPreview(await projectBookModel(projectId));
    } catch (e) {
      setResult(e instanceof Error ? e.message : 'Could not prepare the book preview.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const disabled = !!busy || !!exporting || previewLoading;
  const stats = preview ? bookStats(preview) : null;
  return (
    <View style={styles.box} testID="project-actions">
      <Text style={[styles.title, { color: colors.text }]}>Work on this project</Text>
      <Text style={[styles.meta, { color: colors.textMuted }]}>
        A folder is read as all the documents in it and in the projects inside it. Write a book also reads the project's chats. Results are saved as new documents. Your own documents are not changed.
      </Text>
      <View style={styles.row}>
        <Button title={busy === 'summary' ? 'Summarising' : 'Summarise'} variant="outline" size="small" disabled={disabled} onPress={() => run('summary')} testID="project-action-summary" />
        <Button title={busy === 'elaborate' ? 'Writing' : 'Elaborate'} variant="outline" size="small" disabled={disabled} onPress={() => run('elaborate')} testID="project-action-elaborate" />
        {kind !== 'writing' && <Button title={busy === 'resume' ? 'Reading' : 'Resume coding'} variant="outline" size="small" disabled={disabled} onPress={() => run('resume')} testID="project-action-resume" />}
        <Button title="Write a book from this" variant="outline" size="small" disabled={disabled} onPress={() => run('book')} testID="project-action-book" />
      </View>

      <Text style={[styles.subhead, { color: colors.text }]}>Export as a book</Text>
      <Text style={[styles.meta, { color: colors.textMuted }]}>
        Title page, summary, chapters, section headings and subheadings with page breaks. A story exports only its final published story when one exists.
      </Text>
      <View style={styles.row} testID="project-book-export">
        <Button title={previewLoading ? 'Loading' : 'Preview book'} variant="outline" size="small" disabled={disabled} onPress={() => { void previewBook(); }} testID="project-book-preview" />
        {BOOK_FORMATS.map((format) => (
          <Button
            key={format.id}
            title={exporting === format.id ? 'Saving' : format.label}
            variant="outline"
            size="small"
            disabled={disabled}
            onPress={() => { void exportBook(format.id); }}
            testID={`project-book-export-${format.id}`}
          />
        ))}
      </View>
      {!!result && <Text accessibilityLiveRegion="polite" style={[styles.meta, { color: colors.text }]} testID="project-action-result">{result}</Text>}
      <AppSheet visible={!!preview} onClose={() => setPreview(null)} snapPoints={['75%']} title="Book preview">
        {preview && stats && (
          <ScrollView contentContainerStyle={styles.previewContent} testID="project-book-preview-panel">
            <Text accessibilityRole="header" style={[styles.previewTitle, { color: colors.text }]} testID="project-book-preview-title">{preview.title}</Text>
            <Text style={[styles.previewMeta, { color: colors.textMuted }]} testID="project-book-preview-stats">
              {`${stats.chapters} chapter${stats.chapters === 1 ? '' : 's'} · ${stats.words} words · ${stats.headings} heading${stats.headings === 1 ? '' : 's'}`}
            </Text>
            <Text accessibilityRole="header" style={[styles.previewHeading, { color: colors.text }]}>Summary</Text>
            <Text style={[styles.previewBody, { color: colors.textSecondary }]} testID="project-book-preview-summary">{preview.summary}</Text>
            <Text accessibilityRole="header" style={[styles.previewHeading, { color: colors.text }]}>Contents</Text>
            {preview.chapters.length === 0
              ? <Text style={[styles.previewBody, { color: colors.textSecondary }]}>No chapters yet.</Text>
              : preview.chapters.map((chapter, index) => (
                <View key={`${chapter.title}-${index}`} style={[styles.previewChapter, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                  <Text style={[styles.previewChapterTitle, { color: colors.text }]}>{`${index + 1}. ${chapter.title}`}</Text>
                  {!!chapterExcerpt(chapter.markdown) && (
                    <Text style={[styles.previewChapterBody, { color: colors.textSecondary }]} numberOfLines={2}>{chapterExcerpt(chapter.markdown)}</Text>
                  )}
                </View>
              ))}
          </ScrollView>
        )}
      </AppSheet>
    </View>
  );
};

const styles = StyleSheet.create({
  box: { gap: SPACING.sm, paddingHorizontal: SPACING.lg, paddingVertical: SPACING.md },
  title: { ...TYPOGRAPHY.h3 },
  subhead: { ...TYPOGRAPHY.h3, marginTop: SPACING.sm },
  meta: { ...TYPOGRAPHY.meta },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  previewContent: { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.xxl, gap: SPACING.sm },
  previewTitle: { ...TYPOGRAPHY.h2 },
  previewMeta: { ...TYPOGRAPHY.meta },
  previewHeading: { ...TYPOGRAPHY.label, marginTop: SPACING.sm, textTransform: 'uppercase' },
  previewBody: { ...TYPOGRAPHY.bodySmall, lineHeight: 20 },
  previewChapter: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, gap: SPACING.xs },
  previewChapterTitle: { ...TYPOGRAPHY.body },
  previewChapterBody: { ...TYPOGRAPHY.meta },
});
