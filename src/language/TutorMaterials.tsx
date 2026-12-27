/**
 * Study materials for the language tutor. A file or pasted notes is saved in the Learn a language
 * project, so the tutor's chats and in-lesson help use it. Nothing is sent anywhere by this screen.
 */
import React, { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { useTheme, useThemedStyles } from '../theme';
import { Button } from '../components/Button';
import { createStyles } from './LanguageScreen.styles';
import { languageService } from './languageService';
import { addTutorMaterial, removeTutorMaterial, useTutorMaterials } from './tutorMaterials';

const FILE_MAX_CHARS = 120000;

export const TutorMaterials: React.FC = () => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const materials = useTutorMaterials((state) => state.materials);
  const [busy, setBusy] = useState<'file' | 'notes' | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [showNotes, setShowNotes] = useState(false);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const attachFile = async () => {
    setBusy('file'); setError(''); setNotice('');
    try {
      // Loaded on first use so this screen does not load the file picker or document reader at startup.
      const picker = require('@react-native-documents/picker') as typeof import('@react-native-documents/picker');
      const [picked] = await picker.pick({
        type: [picker.types.pdf, picker.types.docx, picker.types.plainText], mode: 'import', allowMultiSelection: false,
      });
      const [copy] = await picker.keepLocalCopy({
        files: [{ uri: picked.uri, fileName: picked.name ?? 'material' }], destination: 'documentDirectory',
      });
      const path = copy.status === 'success' ? copy.localUri : picked.uri;
      const fileName = picked.name ?? 'material';
      const { documentService } = require('../services/documentService') as typeof import('../services/documentService');
      const doc = await documentService.processDocumentFromPath(path, fileName, FILE_MAX_CHARS);
      const text = doc?.textContent ?? '';
      if (!text.trim()) {
        setError('No readable words were found in that file. Try another file or paste notes.');
        return;
      }
      const outcome = await addTutorMaterial({ sourceName: fileName, text });
      if (!outcome.ok) { setError(outcome.error); return; }
      languageService.refreshTutorProject();
      setNotice(`Added “${outcome.material.title}”. Your tutor can use it now.`);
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

  const saveNotes = async () => {
    setBusy('notes'); setError(''); setNotice('');
    try {
      const outcome = await addTutorMaterial({ title: title.trim() || undefined, sourceName: 'Pasted notes', text: notes });
      if (!outcome.ok) { setError(outcome.error); return; }
      setTitle(''); setNotes(''); setShowNotes(false);
      languageService.refreshTutorProject();
      setNotice(`Added “${outcome.material.title}”. Your tutor can use it now.`);
    } finally {
      setBusy(null);
    }
  };

  const remove = async (id: string, materialTitle: string) => {
    setRemoving(id); setError(''); setNotice('');
    try {
      const outcome = await removeTutorMaterial(id);
      if (!outcome.ok) { setError(outcome.error); return; }
      languageService.refreshTutorProject();
      setNotice(`Removed “${materialTitle}”.`);
    } finally {
      setRemoving(null);
    }
  };

  return (
    <View style={styles.materialsBox} testID="language-materials">
      <Text style={styles.materialsTitle}>Tutor materials</Text>
      <Text style={styles.progressText}>
        Add a PDF, Word file or notes. Your tutor uses it in chats and lesson help. It stays on this device.
      </Text>
      <View style={styles.materialsActions}>
        <Button
          title={busy === 'file' ? 'Reading the file' : 'Add a material file'}
          variant="outline"
          size="small"
          onPress={() => { void attachFile(); }}
          disabled={busy !== null}
          loading={busy === 'file'}
          testID="language-material-add-file"
        />
        <Button
          title={showNotes ? 'Hide notes' : 'Paste notes'}
          variant="outline"
          size="small"
          onPress={() => { setShowNotes((open) => !open); setError(''); }}
          disabled={busy !== null}
          testID="language-material-notes-toggle"
        />
      </View>
      {showNotes && (
        <View style={styles.materialsForm} testID="language-material-notes-form">
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Material title (optional)"
            placeholderTextColor={colors.textMuted}
            style={[styles.materialsInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
            accessibilityLabel="Material title"
            testID="language-material-title"
          />
          <TextInput
            value={notes}
            onChangeText={setNotes}
            placeholder="Paste notes your tutor should use"
            placeholderTextColor={colors.textMuted}
            multiline
            style={[styles.materialsInput, styles.materialsNotes, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
            accessibilityLabel="Notes for your tutor"
            testID="language-material-text"
          />
          <Button
            title={busy === 'notes' ? 'Saving' : 'Save these notes'}
            variant="outline"
            size="small"
            onPress={() => { void saveNotes(); }}
            disabled={busy !== null}
            loading={busy === 'notes'}
            testID="language-material-save-notes"
          />
        </View>
      )}
      {!!error && <Text style={[styles.progressText, { color: colors.error }]} testID="language-material-error">{error}</Text>}
      {!!notice && <Text style={[styles.progressText, { color: colors.success }]} testID="language-material-notice">{notice}</Text>}
      {materials.map((material) => (
        <View key={material.id} style={[styles.materialsRow, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`language-material-${material.id}`}>
          <View style={styles.materialsRowText}>
            <Text style={styles.materialsRowTitle} numberOfLines={1}>{material.title}</Text>
            <Text style={styles.progressText} numberOfLines={1}>{material.sourceName}</Text>
          </View>
          <Button
            title={removing === material.id ? 'Removing' : 'Remove'}
            variant="outline"
            size="small"
            onPress={() => { void remove(material.id, material.title); }}
            disabled={removing !== null || busy !== null}
            loading={removing === material.id}
            testID={`language-material-remove-${material.id}`}
          />
        </View>
      ))}
    </View>
  );
};
