/**
 * Material import for document-led roundtables such as Class from a document and Peer review.
 * Reads a PDF, Word or text file, or one project document, and adds its text to the notes.
 */
import React, { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { pickTextFiles, type PickedText } from '../documents/pickTextFile';
import { loadProjectDocs, type ProjectDoc } from '../artifacts/projectFiles';
import { ragService } from '../services/rag';
import { appendMaterialToNotes, materialTopic, MATERIAL_NOTES_LIMIT, MAX_MATERIAL_CHARS } from './materials';
import { notesLimitFor } from './engine';

const COPY: Record<string, { label: string; hint: string }> = {
  class: {
    label: 'CLASS MATERIAL',
    hint: 'Import a PDF, Word or text file, or use a project document. The teacher uses it for this class. Long files are shortened.',
  },
  'peer-review': {
    label: 'DOCUMENT TO REVIEW',
    hint: 'Import a PDF, Word or text file, or use a project document. The reviewers read this text. Long files are shortened.',
  },
};
const ANY_COPY = {
  label: 'FILES TO DISCUSS',
  hint: 'Import PDF, Word, spreadsheet, slide or text files, or use project documents. Every speaker reads them. Long files are shortened.',
};

interface Props {
  formatId: string;
  notes: string;
  onChangeNotes: (next: string) => void;
  topic: string;
  onChangeTopic: (next: string) => void;
  projectId?: string;
}

export const RoundtableMaterials: React.FC<Props> = ({ formatId, notes, onChangeNotes, topic, onChangeTopic, projectId }) => {
  const styles = useThemedStyles(createStyles);
  const [busy, setBusy] = useState(false);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [projectDocs, setProjectDocs] = useState<ProjectDoc[]>([]);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const copy = COPY[formatId] ?? ANY_COPY;
  const applyMaterial = (files: PickedText[]) => {
    const usable = files.map((f) => ({ name: f.name, text: f.text.trim() })).filter((f) => f.text);
    if (!usable.length) {
      setError('That file has no readable words. Try another file, or paste the text in Notes.');
      return;
    }
    const next = usable.reduce((all, f) => appendMaterialToNotes(all, f.name, f.text), notes);
    onChangeNotes(next);
    if (!topic.trim()) onChangeTopic(materialTopic(usable[0].name) || 'Class material');
    setError('');
    const limit = Math.max(notesLimitFor(formatId), MATERIAL_NOTES_LIMIT);
    const cut = next.length > limit || usable.some((f) => f.text.length > MAX_MATERIAL_CHARS);
    setStatus(`Added material: ${usable.map((f) => f.name).join(', ')}.${cut ? ' This is more than the speakers can read at once, so each file is cut to its first part.' : ''}`);
  };
  const importFile = async () => {
    setError(''); setStatus('');
    setBusy(true);
    try {
      const files = await pickTextFiles();
      if (files.length) applyMaterial(files);
    } catch (e) {
      const why = (e as Error)?.message ?? '';
      setError(why.includes('no readable words') ? `${why} Try another file, or paste the text in Notes.` : 'That file could not be read. Pick a PDF, Word or text file and try again.');
    } finally { setBusy(false); }
  };
  const showProjectDocs = async () => {
    if (!projectId) return;
    setError(''); setStatus(''); setLoadingDocs(true);
    try {
      const docs = await loadProjectDocs(projectId);
      setProjectDocs(docs);
      setStatus(docs.length ? 'Choose a project document below.' : 'This project has no documents yet. Import a file or add a document to the project.');
    } catch {
      setError('Could not load the project documents. Unlock the project or try again.');
    } finally { setLoadingDocs(false); }
  };
  const importProjectDoc = async (doc: ProjectDoc) => {
    if (!projectId) return;
    setError(''); setStatus(''); setBusy(true);
    try {
      const text = await ragService.readDocumentText(projectId, doc.id);
      applyMaterial([{ name: doc.name, text }]);
    } catch {
      setError('Could not read that project document. Unlock the project or try another one.');
    } finally { setBusy(false); }
  };
  return (
    <View style={styles.box} testID="roundtable-material-panel">
      <Text style={styles.label}>{copy.label}</Text>
      <Text style={styles.hint}>{copy.hint}</Text>
      <View style={styles.row}>
        <Button title={busy ? 'Reading the file' : 'Import a document'} variant="outline" disabled={busy || loadingDocs} onPress={() => { void importFile(); }} testID="roundtable-material-import" style={styles.grow} />
        {projectId ? (
          <Button title={loadingDocs ? 'Loading' : 'Project documents'} variant="outline" disabled={busy || loadingDocs} onPress={() => { void showProjectDocs(); }} testID="roundtable-material-project" style={styles.grow} />
        ) : null}
      </View>
      {projectDocs.length > 0 ? (
        <>
          <Text style={styles.label}>PROJECT DOCUMENTS</Text>
          <View style={styles.chips}>
            {projectDocs.map((doc) => (
              <TouchableOpacity
                key={doc.id}
                onPress={() => { void importProjectDoc(doc); }}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={`Use project document ${doc.name}`}
                style={styles.chip}
                testID={`roundtable-material-project-doc-${doc.id}`}
              >
                <Text style={styles.chipText} numberOfLines={1}>{doc.name}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </>
      ) : null}
      {!!status && <Text style={styles.hint} testID="roundtable-material-status">{status}</Text>}
      {!!error && <Text style={styles.error} testID="roundtable-material-error">{error}</Text>}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  box: { gap: SPACING.xs, padding: SPACING.sm, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  label: { ...TYPOGRAPHY.meta, color: colors.textSecondary, marginTop: SPACING.xs },
  hint: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  error: { ...TYPOGRAPHY.meta, color: colors.error },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs, flexWrap: 'wrap' as const },
  grow: { flexGrow: 1 },
  chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  chip: { paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, maxWidth: 240 },
  chipText: { ...TYPOGRAPHY.bodySmall, color: colors.text },
});
