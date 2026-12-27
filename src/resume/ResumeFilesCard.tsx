import React, { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import RNFS from 'react-native-fs';
import { pick as pickDocument, keepLocalCopy, types, isErrorWithCode, errorCodes } from '@react-native-documents/picker';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { ErrorState } from '../components/ErrorState';
import { EmptyState } from '../components/EmptyState';
import { documentService } from '../services/documentService';
import { saveExistingFile } from '../study/exportFiles';
import { useResumeFiles, kindFromName, type ResumeFile } from './resumeStore';
import { addResumeAndReview } from './resumeReview';
import { currentTarget } from '../platform/featureSupport';

/** Upload a resume or CV once; it is read at once; pick the one the tools below use; put a copy where a website's file chooser can find it. */
export const ResumeFilesCard: React.FC<{ selectedId: string | null; onSelect: (file: ResumeFile) => void }> = ({ selectedId, onSelect }) => {
  const styles = useThemedStyles(createStyles);
  const { files, remove, setSharedPath } = useResumeFiles();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const upload = async () => {
    setError(null); setNote(null);
    try {
      const [picked] = await pickDocument({ type: [types.pdf, types.docx, types.plainText], mode: 'import', allowMultiSelection: false });
      setBusy(true);
      const [copy] = await keepLocalCopy({ files: [{ uri: picked.uri, fileName: picked.name ?? 'resume' }], destination: 'documentDirectory' });
      const path = copy.status === 'success' ? copy.localUri : picked.uri;
      const doc = await documentService.processDocumentFromPath(path, picked.name ?? 'resume');
      if (!doc?.textContent?.trim()) {
        setError('Atlantis could not read any words in that file. If it is a scan, open it in a chat first so the vision model can read it, then paste the text below.');
        return;
      }
      const name = picked.name ?? doc.fileName ?? 'resume';
      const id = addResumeAndReview({ kind: kindFromName(name), name, uri: doc.uri ?? path, text: doc.textContent });
      const added = useResumeFiles.getState().files.find((f) => f.id === id);
      if (added) onSelect(added);
    } catch (e) {
      if (!(isErrorWithCode(e) && e.code === errorCodes.OPERATION_CANCELED)) setError('That file could not be added. Pick a PDF, Word or text file and try again.');
    } finally { setBusy(false); }
  };

  const confirmRemove = (file: ResumeFile) => {
    Alert.alert('Remove this resume?', `${file.name} will be removed from Atlantis. A copy saved in Downloads stays.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => remove(file.id) },
    ]);
  };

  const saveToDownloads = async (file: ResumeFile) => {
    setError(null); setNote(null);
    try {
      if (currentTarget() !== 'android') {
        const mime = /\.pdf$/i.test(file.name) ? 'application/pdf' : /\.docx$/i.test(file.name) ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : 'application/octet-stream';
        const saved = await saveExistingFile(file.uri, file.name, mime);
        if (saved) setNote(`Saved ${saved}. Pick it in the website's upload field.`);
        return;
      }
      const dir = RNFS.DownloadDirectoryPath ?? RNFS.DocumentDirectoryPath;
      const target = `${dir}/${file.name}`;
      if (await RNFS.exists(target)) await RNFS.unlink(target);
      await RNFS.copyFile(file.uri.replace(/^file:\/\//, ''), target);
      setSharedPath(file.id, target);
      setNote(`Saved to Downloads as ${file.name}. On a website, tap the upload field and pick it.`);
    } catch { setError('The copy to Downloads failed. Check that Atlantis may save files, then try again.'); }
  };

  return (
    <View style={styles.card} testID="resume-files">
      <Text style={styles.title}>Your resume and CV</Text>
      <Button title={busy ? 'Reading the file' : 'Upload a resume or CV'} onPress={upload} disabled={busy} testID="resume-upload" />
      {error ? <ErrorState message={error} retry={{ onPress: upload }} testID="resume-upload-error" /> : null}
      {note ? <Text style={styles.note} testID="resume-note">{note}</Text> : null}
      {files.length === 0 ? <EmptyState icon="file-text" title="No resume uploaded" body="Upload it once and every tool here, and the browser, can use it." testID="resume-files-empty" /> : null}
      {files.map((f) => (
        <View key={f.id} style={styles.row} testID={`resume-file-${f.id}`}>
          <Text style={styles.name}>{`${f.kind === 'cv' ? 'CV' : 'Resume'}: ${f.name}${f.id === selectedId ? ' (in use)' : ''}`}</Text>
          <View style={styles.actions}>
            <Button title="Use for tools" size="small" variant="outline" disabled={f.id === selectedId} onPress={() => onSelect(f)} testID={`resume-use-${f.id}`} />
            <Button title="Save to Downloads" size="small" variant="outline" onPress={() => saveToDownloads(f)} testID={`resume-share-${f.id}`} />
            <Button title="Remove" size="small" variant="outline" onPress={() => confirmRemove(f)} testID={`resume-remove-${f.id}`} />
          </View>
        </View>
      ))}
    </View>
  );
};

const createStyles = (colors: ThemeColors) => ({
  card: { gap: SPACING.sm, padding: SPACING.md, borderWidth: 1, borderColor: colors.border, borderRadius: 8 },
  title: { ...TYPOGRAPHY.h3, color: colors.text },
  note: { ...TYPOGRAPHY.body, color: colors.textSecondary },
  row: { gap: SPACING.xs },
  name: { ...TYPOGRAPHY.body, color: colors.text },
  actions: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
});
