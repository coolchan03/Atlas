import { OfficialStandardButton } from '../components/OfficialStandardButton';
import { DocRoleLine } from '../components/DocRoleLine';
import { SourceRulesBox } from '../components/SourceRulesBox';
import { CaseFileCard } from '../components/CaseFileCard';
import { ProjectDocumentComparison } from '../components/ProjectDocumentComparison';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text, TouchableOpacity, Switch, ActivityIndicator, ScrollView, Platform } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { pick, isErrorWithCode, errorCodes } from '@react-native-documents/picker';

import { resolvePickedFileUri } from '../utils/resolvePickedFileUri';
import { Button } from '../components/Button';
import { showAlert, AlertState } from '../components/CustomAlert';
import { ragService } from '../services/rag';
import { useProjectStore } from '../stores/projectStore';
import type { RagDocument } from '../services/rag';
import { isPickerStuck } from '../utils/pickerErrorUtils';
import { EmptyState } from '../components/EmptyState';
import { AddLinkBox } from '../knowledge/AddLinkBox';
import { AddProjectDocumentMenu } from '../knowledge/AddProjectDocumentMenu';
import { exportProjectDocument } from '../projects/projectDocumentExport';
import { usePrivatePickerAuthorization } from './knowledge/usePrivatePickerAuthorization';

const formatFileSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  return bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export interface KBSectionProps {
  projectId: string;
  colors: any;
  styles: any;
  setAlertState: (state: AlertState) => void;
  onNavigateToKb: () => void;
  onDocumentPress: (doc: RagDocument) => void;
  /** Opens the project document editor with the new text or Markdown file's name. */
  onCreateDocument: (name: string) => void;
}

export const KnowledgeBaseSection: React.FC<KBSectionProps> = ({ projectId, colors, styles, setAlertState, onNavigateToKb, onDocumentPress, onCreateDocument }) => {
  const [kbDocs, setKbDocs] = useState<RagDocument[]>([]);
  const citeBooks = useProjectStore((s) => s.projects.find((p) => p.id === projectId)?.citeBooks);
  const verifiedAnswers = useProjectStore(s => s.projects.find(p => p.id === projectId)?.verifiedAnswers);
  const protectedProject = useProjectStore(s => !!s.projects.find(p => p.id === projectId)?.pinVerifier);
  const [indexingFile, setIndexingFile] = useState<string | null>(null);
  const [isPicking, setIsPicking] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const isPickingRef = useRef(false);
  const firstFocus = useRef(true);
  const authorizePickedFile = usePrivatePickerAuthorization(projectId);

  const loadKbDocs = useCallback(async () => {
    try { setKbDocs(await ragService.getDocumentsByProject(projectId)); }
    catch (err: any) { setAlertState(showAlert('Error', err?.message || 'Failed to load documents')); }
  }, [projectId, setAlertState]);

  useEffect(() => { loadKbDocs(); }, [loadKbDocs]);
  // Reload when coming back from writing or editing a shared document.
  useFocusEffect(useCallback(() => {
    if (firstFocus.current) { firstFocus.current = false; return; }
    void loadKbDocs();
  }, [loadKbDocs]));

  const handleAddDocument = async () => {
    if (isPickingRef.current) return;
    isPickingRef.current = true;
    setIsPicking(true);
    try {
      // iOS: 'import' → Apple copies the file before handing it to us, original untouched.
      // Android: 'open' → returns a content:// URI; keepLocalCopy() copies it to a real path.
      const files = Platform.OS === 'android'
        ? await pick({ mode: 'open', allowMultiSelection: true })
        : await pick({ mode: 'import', allowMultiSelection: true });
      if (!files?.length) return;
      // A protected project's vault may have locked while the system picker was open: ask for the PIN again before indexing.
      await authorizePickedFile(protectedProject);

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const fileName = file.name || 'document';
        setIndexingFile(files.length > 1 ? `${fileName} (${i + 1}/${files.length})` : fileName);

        const pathForDb = await resolvePickedFileUri(file.uri, fileName);

        await ragService.indexDocument({ projectId, filePath: pathForDb, fileName, fileSize: file.size || 0 });
        await loadKbDocs();
      }
    } catch (err: any) {
      if (isErrorWithCode(err) && err.code === errorCodes.OPERATION_CANCELED) return;
      if (isPickerStuck(err)) {
        setAlertState(showAlert(
          'File Picker Unavailable',
          "The file picker isn't responding. Please close and reopen the app, then try again.",
        ));
        return;
      }
      setAlertState(showAlert('Error', err.message || 'Failed to index document'));
    } finally {
      isPickingRef.current = false;
      setIsPicking(false);
      setIndexingFile(null);
    }
  };

  const handleToggleDocument = async (docId: number, enabled: boolean) => {
    try { await ragService.toggleDocument(docId, enabled); await loadKbDocs(); }
    catch (err: any) { setAlertState(showAlert('Error', err?.message || 'Failed to update document')); }
  };

  const handleExportDocument = async (doc: RagDocument) => {
    try {
      const saved = await exportProjectDocument(projectId, { id: doc.id, name: doc.name, path: doc.path });
      if (saved) setAlertState(showAlert('Exported', `"${saved}" was saved where you chose.`));
    } catch (err: any) {
      setAlertState(showAlert('Could not export', err?.message || 'Try again.'));
    }
  };

  const handleDeleteDocument = (doc: RagDocument) => {
    setAlertState(showAlert(
      'Remove Document',
      `Remove "${doc.name}" from the knowledge base?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            ragService.deleteDocument(doc.id)
              .then(() => loadKbDocs())
              .catch((err: any) => setAlertState(showAlert('Error', err?.message || 'Failed to remove document')));
          },
        },
      ]));
  };

  return (
    <View style={styles.sectionContent}>
      <View style={styles.sectionHeader}>
        <TouchableOpacity style={styles.sectionTitleRow} onPress={onNavigateToKb} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Open knowledge base">
          <Text style={styles.sectionTitle}>Knowledge Base</Text>
          {kbDocs.length > 0 && <Text style={styles.sectionCount}>{kbDocs.length}</Text>}
        </TouchableOpacity>
        <View style={styles.sectionActions}>
          <Button title="Add" variant="primary" size="small" onPress={() => setAddOpen(true)}
            disabled={isPicking || !!indexingFile}
            icon={<Icon name="plus" size={16} color={colors.primary} />} />
          <TouchableOpacity onPress={onNavigateToKb} accessibilityRole="button" accessibilityLabel="Open knowledge base" style={styles.navIcon}>
            <Icon name="chevron-right" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
      </View>

      <AddLinkBox projectId={projectId} onSaved={() => { void loadKbDocs(); }} />

      {indexingFile && (
        <View style={styles.kbIndexing}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={styles.kbIndexingText} numberOfLines={1}>Indexing {indexingFile}...</Text>
        </View>
      )}

      {kbDocs.length > 0 && (
        <View style={styles.kbIndexing} testID="project-cite-books">
          <Switch value={!!citeBooks} onValueChange={(v) => useProjectStore.getState().updateProject(projectId, { citeBooks: v })} accessibilityLabel="Cite my books" testID="project-cite-switch" />
          <Text style={styles.kbIndexingText}>Cite my books: answers quote the passage, name the document, and say "Not in your books" when it is not there.</Text>
        </View>
      )}

      <View style={styles.kbIndexing}>
        <Switch value={!!verifiedAnswers} onValueChange={v => useProjectStore.getState().updateProject(projectId, { verifiedAnswers: v })} accessibilityLabel="Verified answer mode" testID="verified-answer-switch" />
        <Text style={styles.kbIndexingText}>Verified answer mode: request source-only factual answers and flag missing or invalid citations. Citation checks are not proof of accuracy.</Text>
      </View>
      {kbDocs.length > 0 && <SourceRulesBox projectId={projectId} names={kbDocs.map((d) => d.name)} />}
      {kbDocs.length > 0 && <CaseFileCard projectId={projectId} names={kbDocs.map((d) => d.name)} />}
      {!protectedProject && <ProjectDocumentComparison projectId={projectId} docs={kbDocs} />}

      {kbDocs.length === 0 && !indexingFile ? (
        <View style={styles.emptyState}>
          <EmptyState icon="file-text" title="No documents added" body="Tap Add above to choose a file from this device or create a text file in Atlantis." />
        </View>
      ) : (
        <ScrollView style={styles.sectionList} nestedScrollEnabled>
          {kbDocs.map((doc) => (
            <TouchableOpacity key={doc.id} style={styles.kbDocRow} onPress={() => onDocumentPress(doc)} activeOpacity={0.7}>
              <View style={styles.kbDocInfo}>
                <Text style={styles.kbDocName} numberOfLines={1}>{doc.name}</Text>
                <Text style={styles.kbDocSize}>{formatFileSize(doc.size)}</Text>
                <DocRoleLine name={doc.name} names={kbDocs.map((d) => d.name)} projectId={projectId} />
              </View>
              <OfficialStandardButton name={doc.name} size={14} />
              <TouchableOpacity accessibilityLabel={`Export ${doc.name}`} testID={`project-doc-export-${doc.id}`} style={styles.kbDocDelete} onPress={() => { void handleExportDocument(doc); }}>
                <Icon name="download" size={14} color={colors.textSecondary} />
              </TouchableOpacity>
              <Switch accessibilityLabel={`Use ${doc.name}`} value={doc.enabled === 1} onValueChange={(val) => handleToggleDocument(doc.id, val)}
                trackColor={{ false: colors.border, true: colors.primary }} />
              <TouchableOpacity accessibilityLabel="Delete" style={styles.kbDocDelete} onPress={() => handleDeleteDocument(doc)}>
                <Icon name="trash-2" size={14} color={colors.error} />
              </TouchableOpacity>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
      <AddProjectDocumentMenu visible={addOpen} onClose={() => setAddOpen(false)} onPickFiles={() => { void handleAddDocument(); }} onCreate={onCreateDocument} />
    </View>
  );
};
