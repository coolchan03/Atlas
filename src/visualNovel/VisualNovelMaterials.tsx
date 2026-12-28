/**
 * Your own materials for story lessons: import a PDF, Word or text file, or paste notes. Atlantis builds
 * an offline lesson from the text only. Materials stay on this device.
 */
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { materialCoverage, MAX_MATERIAL_SOURCE_CHARS } from './materials';
import { useVisualNovelStore } from './store';

export const VisualNovelMaterials: React.FC = () => {
  const { colors } = useTheme();
  const materials = useVisualNovelStore((s) => s.materials);
  const addMaterial = useVisualNovelStore((s) => s.addMaterial);
  const continueMaterial = useVisualNovelStore((s) => s.continueMaterial);
  const removeMaterial = useVisualNovelStore((s) => s.removeMaterial);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const attachFile = async () => {
    setBusy('file'); setError(''); setNotice('');
    try {
      // Loaded on first use so the rest of the screen does not load the file picker or document reader.
      const picker = require('@react-native-documents/picker') as typeof import('@react-native-documents/picker');
      const [picked] = await picker.pick({
        type: [picker.types.pdf, picker.types.docx, picker.types.plainText], mode: 'import', allowMultiSelection: false,
      });
      const fileName = picked.name ?? 'material';
      const { documentService } = require('../services/documentService') as typeof import('../services/documentService');
      // Only the text is kept. The picker's temporary copy is removed by textFromPicked; no document copy is saved.
      const text = await documentService.textFromPicked(picked.uri, fileName, MAX_MATERIAL_SOURCE_CHARS);
      if (!text.trim()) {
        setError('No readable words were found in that file. Try another file or paste notes.');
        return;
      }
      const outcome = addMaterial({ sourceName: fileName, text, license: 'imported' });
      if (!outcome.ok) { setError(outcome.error); return; }
      const made = useVisualNovelStore.getState().materials.find((item) => item.id === outcome.materialId);
      const coverage = made ? materialCoverage(made) : null;
      const more = coverage && !coverage.complete ? ` ${coverage.label}` : '';
      setNotice(`Added “${made?.title ?? fileName}”. It is selected for the next lesson.${more}`);
    } catch (e) {
      let canceled = false;
      try {
        const picker = require('@react-native-documents/picker') as typeof import('@react-native-documents/picker');
        canceled = picker.isErrorWithCode(e) && e.code === picker.errorCodes.OPERATION_CANCELED;
      } catch { /* keep the plain error below */ }
      if (canceled) return;
      const message = e instanceof Error && /No readable text|clearer copy/i.test(e.message)
        ? 'No readable words were found in that file. Try another file or paste notes.'
        : 'That file could not be added. Pick a PDF, Word or text file and try again.';
      setError(message);
    } finally {
      setBusy(null);
    }
  };

  const addNotes = () => {
    setBusy('notes'); setError(''); setNotice('');
    try {
      const outcome = addMaterial({
        title: title.trim() || undefined,
        sourceName: 'Pasted notes',
        text: notes,
        license: 'user',
      });
      if (!outcome.ok) { setError(outcome.error); return; }
      const made = useVisualNovelStore.getState().materials.find((item) => item.id === outcome.materialId);
      const coverage = made ? materialCoverage(made) : null;
      const more = coverage && !coverage.complete ? ` ${coverage.label}` : '';
      setTitle('');
      setNotes('');
      setNotice(`Added “${made?.title ?? 'your notes'}”. It is selected for the next lesson.${more}`);
    } finally {
      setBusy(null);
    }
  };

  const continueSection = (materialId: string) => {
    setBusy(`continue:${materialId}`); setError(''); setNotice('');
    try {
      const outcome = continueMaterial(materialId);
      if (!outcome.ok) { setError(outcome.error); return; }
      setNotice(`Added questions from section ${outcome.sectionIndex + 1} of ${outcome.totalSections}. ${outcome.coverageLabel}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={styles.box} testID="vn-materials">
      <Text style={[styles.sectionTitle, { color: colors.text }]}>Your own material (optional)</Text>
      <Text style={[styles.help, { color: colors.textMuted }]}>
        Add a PDF, Word file or text file, or paste notes. Atlantis makes 4 or 5 questions from each 24,000-character
        section and keeps the text so you can continue with the next section. The material stays on this device and
        works offline. Do not add a file you are not allowed to use.
      </Text>

      <Button
        title={busy === 'file' ? 'Reading the file' : 'Import a file'}
        variant="outline"
        onPress={() => { void attachFile(); }}
        disabled={busy !== null}
        loading={busy === 'file'}
        testID="vn-material-attach"
        style={styles.button}
      />

      <Text style={[styles.label, { color: colors.textMuted }]}>PASTE NOTES</Text>
      <TextInput
        value={title}
        onChangeText={setTitle}
        placeholder="Material title (optional)"
        placeholderTextColor={colors.textMuted}
        style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
        accessibilityLabel="Material title"
        testID="vn-material-notes-title"
      />
      <TextInput
        value={notes}
        onChangeText={setNotes}
        placeholder="Paste at least 4 full sentences here"
        placeholderTextColor={colors.textMuted}
        multiline
        style={[styles.input, styles.notes, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
        accessibilityLabel="Notes to turn into a lesson"
        testID="vn-material-notes-text"
      />
      <Button
        title={busy === 'notes' ? 'Making the lesson' : 'Add these notes as a lesson'}
        variant="outline"
        onPress={addNotes}
        disabled={busy !== null}
        testID="vn-material-add-notes"
        style={styles.button}
      />
      {!!error && <Text style={[styles.help, { color: colors.error }]} testID="vn-material-error">{error}</Text>}
      {!!notice && <Text style={[styles.help, { color: colors.success }]} testID="vn-material-notice">{notice}</Text>}

      {materials.length > 0 && (
        <View style={styles.list} testID="vn-material-list">
          <Text style={[styles.label, { color: colors.textMuted }]}>YOUR MATERIALS</Text>
          {materials.map((material) => {
            const coverage = materialCoverage(material);
            const continuing = busy === `continue:${material.id}`;
            return (
              <View key={material.id} style={[styles.row, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`vn-material-row-${material.id}`}>
                <View style={styles.rowText}>
                  <Text style={[styles.rowTitle, { color: colors.text }]} numberOfLines={1}>{material.title}</Text>
                  <Text style={[styles.help, { color: colors.textMuted }]} numberOfLines={1}>
                    {material.license === 'user' ? 'Pasted notes' : material.sourceName}
                  </Text>
                  <Text style={[styles.help, { color: colors.textMuted }]} testID={`vn-material-coverage-${material.id}`}>
                    {coverage.label}
                  </Text>
                  {coverage.nextRange ? (
                    <Button
                      title={continuing ? 'Adding the next section' : 'Continue with next section'}
                      variant="outline"
                      size="small"
                      onPress={() => continueSection(material.id)}
                      disabled={busy !== null}
                      testID={`vn-material-continue-${material.id}`}
                    />
                  ) : null}
                </View>
                <Button
                  title="Remove"
                  variant="outline"
                  size="small"
                  onPress={() => removeMaterial(material.id)}
                  disabled={busy !== null}
                  testID={`vn-material-remove-${material.id}`}
                />
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  box: { gap: SPACING.sm, marginTop: SPACING.xs },
  sectionTitle: { ...TYPOGRAPHY.h2, marginTop: SPACING.sm },
  help: { ...TYPOGRAPHY.bodySmall },
  label: { ...TYPOGRAPHY.label, textTransform: 'uppercase' as const, marginTop: SPACING.xs },
  button: { minHeight: 48 },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: 8, padding: SPACING.sm, minHeight: 48 },
  notes: { minHeight: 110, textAlignVertical: 'top' as const },
  list: { gap: SPACING.xs, marginTop: SPACING.xs },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm, borderWidth: 1, borderRadius: 10, padding: SPACING.sm },
  rowText: { flex: 1, gap: 4 },
  rowTitle: { ...TYPOGRAPHY.body },
});
