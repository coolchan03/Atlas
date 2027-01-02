import { OfficialStandardButton } from '../components/OfficialStandardButton';
import { DocRoleLine } from '../components/DocRoleLine';
import { ProjectPinGate } from '../components/ProjectPinGate';
import { isProtectedProjectUnlocked } from '../stores/protectionState';
import { protectedVault } from '../stores/protectedProjectVault';
import { usePrivatePickerAuthorization } from './knowledge/usePrivatePickerAuthorization';
import { ResearchLibrariesSection } from '../components/ResearchLibrariesSection';
import { describeLibrary, type LibraryStats } from '../services/rag/libraryStats';
import { IndexStopped, gate, useIndexControl } from '../services/rag/indexControl';
/* eslint-disable complexity -- One screen renders the header, indexing banners, error cards and document list. */
import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  Switch,
  ActivityIndicator,
  Alert,
  Platform,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Icon from 'react-native-vector-icons/Feather';
import { pick, isErrorWithCode, errorCodes } from '@react-native-documents/picker';
import { resolvePickedFileUri } from '../utils/resolvePickedFileUri';
import { localUniqueId } from '../utils/uniqueId';
import { importZipPack } from '../atlasTools/packImport';
import logger from '../utils/logger';
import { useTheme, useThemedStyles } from '../theme';
import { useWideLayout } from '../hooks/useWideLayout';
import { createStyles } from './KnowledgeBaseScreen.styles';
import { useProjectStore } from '../stores';
import { ragService } from '../services/rag';
import type { RagDocument } from '../services/rag';
import { RootStackParamList } from '../navigation/types';
import { isPickerStuck } from '../utils/pickerErrorUtils';
import { EmptyState } from '../components/EmptyState';
import { ReadingQueueCard } from '../researchDraft/ReadingQueueCard';
import { useReadingQueue } from '../researchDraft/readingQueueStore';
import { AddProjectDocumentMenu } from '../knowledge/AddProjectDocumentMenu';
import { exportProjectDocument } from '../projects/projectDocumentExport';
import { projectDocRoute } from '../artifacts/projectFiles';
import { ConnectButton } from '../connect/ConnectButton';
import { SIZES } from '../design/tokens';

const hitTarget = { minWidth: SIZES.touchTarget, minHeight: SIZES.touchTarget, alignItems: 'center' as const, justifyContent: 'center' as const };
const localStyles = StyleSheet.create({
  docOpen: { minHeight: SIZES.touchTarget, justifyContent: 'center' as const },
});

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;
type RouteProps = RouteProp<RootStackParamList, 'KnowledgeBase'>;


const formatFileSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  return bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

async function chooseIndexFiles(replacement:boolean){
  const files=Platform.OS==='android'?await pick({mode:'open',allowMultiSelection:!replacement}):await pick({mode:'import',allowMultiSelection:!replacement});
  return replacement?files.slice(0,1):files;
}
function indexCopyName(fileName:string){return `${localUniqueId('index')}_${fileName.replace(/[\\/]/g,'_')}`;}

export const KnowledgeBaseScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<RouteProps>();
  const { projectId } = route.params;
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const wide = useWideLayout(1100);

  const [kbDocs, setKbDocs] = useState<RagDocument[]>([]);
  const [indexingFile, setIndexingFile] = useState<string | null>(null);
  const [stats, setStats] = useState<LibraryStats | null>(null);
  const control = useIndexControl();
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isPicking, setIsPicking] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [readMixedScans, setReadMixedScans] = useState(false);
  const [indexError, setIndexError] = useState<{ fileName: string; message: string; replacement?:RagDocument } | null>(null);
  const isPickingRef = useRef(false);
  const fileActionBusy = isPicking || !!indexingFile;

  const project = useProjectStore((s) => s.getProject(projectId));
  const privateProject=!!project?.pinVerifier;
  const locked=privateProject&&!isProtectedProjectUnlocked(projectId);
  const authorizePickedFile=usePrivatePickerAuthorization(projectId);

  const loadKbDocs = useCallback(async () => {
    try {
      setIsLoading(true);
      setLoadError(null);
      const docs=await ragService.getDocumentsByProject(projectId);
      const nextStats=await ragService.libraryStats(projectId).catch(() => null);
      if(privateProject&&!protectedVault.isOpen(projectId))return;
      setKbDocs(docs);setStats(nextStats);
    } catch (err: any) {
      setLoadError(err?.message || 'Failed to load documents');
    } finally {
      setIsLoading(false);
    }
  }, [projectId,privateProject]);

  useEffect(() => {
    if(locked){setKbDocs([]);setStats(null);setIndexError(null);setLoadError(null);return;}
    loadKbDocs();
    // Passages whose indexing was cut off are finished quietly, and the list is read again if any were.
    void ragService.resumeIndexing(projectId).then((n) => { if (n > 0) loadKbDocs(); }).catch(() => undefined);
  }, [loadKbDocs, projectId,locked]);

  // Reload when coming back from writing or editing a shared document.
  const firstFocus = useRef(true);
  useFocusEffect(useCallback(() => {
    if (firstFocus.current) { firstFocus.current = false; return; }
    loadKbDocs();
  }, [loadKbDocs]));

  const pickAndIndex = async (replacement?: RagDocument) => {
    if (isPickingRef.current) {
      logger.log('[KnowledgeBase] blocked — picker already in flight');
      return;
    }
    isPickingRef.current = true;
    setIsPicking(true);
    setIndexError(null);
    logger.log(`[KnowledgeBase] picker opening — platform: ${Platform.OS}, projectId: ${projectId}`);
    try {
      // iOS: 'import' → Apple copies the file before handing it to us, original untouched.
      // Android: 'open' → returns a content:// URI; keepLocalCopy() copies it to a real path.
      const files = await chooseIndexFiles(!!replacement);
      if (!files?.length) {
        logger.log('[KnowledgeBase] picker returned empty result');
        return;
      }
      logger.log(`[KnowledgeBase] picker returned ${files.length} file(s)`);
      await authorizePickedFile(privateProject);

      control.begin();
      const notes: string[] = [];
      for (let i = 0; i < files.length; i++) {
        if (!(await gate())) break; // paused here until resumed, or stopped: the files already added stay
        const file = files[i];
        const fileName = file.name || 'document';
        setIndexingFile(files.length > 1 ? `${fileName} (${i + 1}/${files.length})` : fileName);

        const copyName = indexCopyName(fileName);
        const pathForDb = await resolvePickedFileUri(file.uri, copyName);
        logger.log(`[KnowledgeBase] indexing file ${i + 1}/${files.length}`);

        try {
          const docId = await ragService.indexDocument({
            projectId, filePath: pathForDb, fileName, fileSize: file.size || 0, gate, readMixedScans, replacesDocId:replacement?.id,
            onProgress: (p) => { if (/^Reading|^Embedding passages/.test(p.message)) setIndexingFile(p.message); else if (p.stage === 'done' && p.message.length > 5) notes.push(`${fileName}: ${p.message.replace(/^Done\.\s*/, '')}`); },
          });
          logger.log('[KnowledgeBase] indexed successfully');
          useReadingQueue.getState().queueImported(projectId, docId, fileName);
        } catch (indexErr: any) {
          // The index aborted mid-way and rolled back (ragService.indexDocument is atomic — no
          // half-indexed doc is left behind). Surface it as a persistent, retriable error card on
          // the screen rather than a fire-and-forget alert, so the user sees the failure and can retry.
          if (indexErr instanceof IndexStopped) break; // the person pressed stop: not an error
          logger.error('[KnowledgeBase] document indexing failed');
          setIndexError({ fileName, message: indexErr?.message || 'Unknown error', replacement });
        }
      }
      await loadKbDocs();
      if (notes.length) Alert.alert(replacement?'Replaced':'Added', notes.join('\n\n')); // pages read from pictures can have misread characters, and some may not have been readable
    } catch (err: any) {
      if (err instanceof IndexStopped) return;
      if (isErrorWithCode(err) && err.code === errorCodes.OPERATION_CANCELED) {
        logger.log('[KnowledgeBase] picker cancelled by user');
        return;
      }
      if (isPickerStuck(err)) {
        logger.warn(`[KnowledgeBase] picker stuck — code: ${err?.code}, message: ${err?.message}`);
        Alert.alert('File Picker Unavailable', "The file picker isn't responding. Please close and reopen the app, then try again.");
        return;
      }
      logger.error(`[KnowledgeBase] picker error — code: ${err?.code}, message: ${err?.message}`);
      Alert.alert('Error', err?.message || 'Failed to index documents');
    } finally {
      isPickingRef.current = false;
      setIsPicking(false);
      setIndexingFile(null);
      control.end();
      logger.log('[KnowledgeBase] picker settled, lock released');
    }
  };


  // Atlas: import a whole .zip pack of text files at once.
  const handleImportPack = async () => {
    if (isPickingRef.current) return;
    isPickingRef.current = true;
    setIsPicking(true);
    setIndexError(null);
    try {
      const r = await importZipPack(projectId, (m) => setIndexingFile(m));
      if (r) {
        await loadKbDocs();
        Alert.alert(
          'Pack imported',
          `${r.added} added, ${r.skipped} already here${r.failed.length ? [", ", String(r.failed.length), " failed (", String(r.failed.slice(0, 3).map((f) => f.name).join(', ')), String(r.failed.length > 3 ? '...' : ''), ")"].join("") : ''}${r.ignored.length ? [", ", String(r.ignored.length), " not added because Atlantis cannot read that kind of file (", String(r.ignored.slice(0, 3).join(', ')), String(r.ignored.length > 3 ? '...' : ''), ")"].join("") : ''}.${r.total === 0 ? ' Nothing in the zip could be added.' : ''}`,
        );
      }
    } catch (err: any) {
      if (!(isErrorWithCode(err) && err.code === errorCodes.OPERATION_CANCELED)) {
        Alert.alert('Import failed', err?.message || 'Could not import the pack');
      }
    } finally {
      isPickingRef.current = false;
      setIsPicking(false);
      setIndexingFile(null);
    }
  };

  const handleToggleDocument = async (docId: number, enabled: boolean) => {
    try {
      await ragService.toggleDocument(docId, enabled);
      await loadKbDocs();
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to update document');
    }
  };

  const handleDeleteDocument = (doc: RagDocument) => {
    Alert.alert(
      'Remove Document',
      `Remove "${doc.name}" from the knowledge base?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await ragService.deleteDocument(doc.id);
              await loadKbDocs();
            } catch (err: any) {
              Alert.alert('Error', err?.message || 'Failed to remove document');
            }
          },
        },
      ]
    );
  };

  const handleReplaceDocument = (doc:RagDocument) => {
    Alert.alert('Replace indexed document', `Choose a new file for ${doc.name}. The existing index stays in place until the new file is fully indexed.`, [
      {text:'Cancel',style:'cancel'}, {text:'Choose replacement',onPress:()=>{pickAndIndex(doc);}},
    ]);
  };

  const handleExportDocument = async (doc: RagDocument) => {
    try {
      const saved = await exportProjectDocument(projectId, { id: doc.id, name: doc.name, path: doc.path });
      if (saved) Alert.alert('Exported', `"${saved}" was saved where you chose.`);
    } catch (err: any) {
      Alert.alert('Could not export', err?.message || 'Try again.');
    }
  };

  const renderDoc = ({ item }: { item: RagDocument }) => (
    <View style={styles.docRow} testID={`kb-doc-${item.id}`}>
      <TouchableOpacity
        style={[styles.docInfo, localStyles.docOpen]}
        onPress={() => { const r = projectDocRoute(projectId, { id: item.id, name: item.name, path: item.path, size: item.size }); (navigation.navigate as any)(r.screen, r.params); }}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`Open ${item.name}`}
        accessibilityHint="Opens this document"
      >
        <Text style={styles.docName} numberOfLines={1}>{item.name}</Text>
        <Text style={styles.docSize}>{formatFileSize(item.size)}{stats?.documents.find((d) => d.id === item.id) ? ` · ${stats.documents.find((d) => d.id === item.id)!.chunks.toLocaleString('en-US')} passages` : ''}</Text>
        {item.id>0&&<DocRoleLine name={item.name} names={kbDocs.map((d) => d.name)} projectId={projectId} />}
      </TouchableOpacity>
      {item.id>0&&<OfficialStandardButton name={item.name} />}
      <Switch accessibilityLabel={`Use ${item.name}`}
        accessibilityState={{ checked: item.enabled === 1, disabled: fileActionBusy }}
        disabled={fileActionBusy}
        value={item.enabled === 1}
        onValueChange={(val) => handleToggleDocument(item.id, val)}
        trackColor={{ false: colors.border, true: colors.primary }}
      />
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Export ${item.name}`} accessibilityState={{ disabled: fileActionBusy }} disabled={fileActionBusy} testID={`kb-export-${item.id}`} style={[styles.docDelete, hitTarget]} onPress={() => { void handleExportDocument(item); }}>
        <Icon name="download" size={16} color={colors.textSecondary} />
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Replace ${item.name}`} accessibilityState={{ disabled: fileActionBusy }} disabled={fileActionBusy} style={[styles.docDelete, hitTarget]} onPress={()=>handleReplaceDocument(item)}>
        <Icon name="refresh-cw" size={16} color={colors.primary} />
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Delete ${item.name}`} accessibilityState={{ disabled: fileActionBusy }} disabled={fileActionBusy} style={[styles.docDelete, hitTarget]} onPress={() => handleDeleteDocument(item)}>
        <Icon name="trash-2" size={16} color={colors.error} />
      </TouchableOpacity>
    </View>
  );

  if(locked)return <SafeAreaView style={styles.container}><ProjectPinGate projectId={projectId}/></SafeAreaView>;
  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => navigation.goBack()} style={[styles.backButton, hitTarget]}>
          <Icon name="arrow-left" size={20} color={colors.text} />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle} numberOfLines={1} accessibilityRole="header">
            {project?.name || 'Knowledge Base'}
          </Text>
        </View>
        <TouchableOpacity onPress={() => navigation.navigate('ProjectDocument', { projectId })} style={[styles.addButton, hitTarget]} accessibilityRole="button" accessibilityLabel="Write a shared document">
          <Icon name="edit-3" size={20} color={colors.primary} />
        </TouchableOpacity>
        <TouchableOpacity onPress={handleImportPack} style={[styles.addButton, hitTarget]} disabled={fileActionBusy} accessibilityRole="button" accessibilityLabel="Import a .zip pack" accessibilityState={{ disabled: fileActionBusy }}>
          <Icon name="package" size={20} color={colors.primary} />
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Add a document" accessibilityState={{ disabled: fileActionBusy }} onPress={() => setAddOpen(true)} style={[styles.addButton, hitTarget]} disabled={fileActionBusy}>
          {indexingFile ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Icon name="plus" size={20} color={colors.primary} />
          )}
        </TouchableOpacity>
        <ConnectButton />
      </View>

      {!indexingFile && <View style={styles.indexingBanner}>
        <Text style={styles.indexingText}>Also read scanned pages in mixed PDFs (requires a vision model)</Text>
        <Switch accessibilityLabel="Read scanned pages in mixed PDFs" value={readMixedScans} onValueChange={setReadMixedScans} disabled={isPicking} />
      </View>}
      {indexingFile && (
        <View style={styles.indexingBanner}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={styles.indexingText}>{control.paused ? 'Pause asked: waits at the next page or embedding batch. ' : ''}{/^(Adding|Copying|Unpacking|Reading|Embedding)/.test(indexingFile) ? indexingFile : `Indexing ${indexingFile}…`}</Text>
          <TouchableOpacity onPress={control.paused ? control.resume : control.pause} accessibilityRole="button" accessibilityLabel={control.paused ? 'Resume indexing' : 'Pause indexing'} testID="kb-pause" style={hitTarget}><Text style={{ color: colors.primary }}>{control.paused ? 'Resume' : 'Pause'}</Text></TouchableOpacity>
          <TouchableOpacity onPress={control.stop} accessibilityRole="button" accessibilityLabel="Stop indexing" testID="kb-stop" style={hitTarget}><Text style={{ color: colors.error }}>Stop</Text></TouchableOpacity>
        </View>
      )}

      <ResearchLibrariesSection projectId={projectId} />

      {!!describeLibrary(stats) && !indexingFile && <Text style={styles.docSize} testID="kb-library-size">{describeLibrary(stats)}</Text>}

      <ReadingQueueCard projectId={projectId} />
      {indexError && !indexingFile && (
        <View style={styles.errorCard} testID="kb-index-error-card">
          <Icon name="alert-triangle" size={16} color={colors.error} />
          <View style={styles.errorTextWrap}>
            <Text style={styles.errorTitle} numberOfLines={2}>
              Couldn't {indexError.replacement?'replace':'add'} "{indexError.fileName}"
            </Text>
            <Text style={styles.errorMessage} numberOfLines={3} testID="kb-index-error-message">{indexError.message}</Text>
          </View>
          <TouchableOpacity
            style={[styles.errorRetry, hitTarget]}
            testID="kb-index-retry"
            accessibilityRole="button"
            accessibilityLabel={`Retry ${indexError.fileName}`}
            accessibilityState={{ disabled: isPicking }}
            onPress={()=>{pickAndIndex(indexError.replacement);}}
            disabled={isPicking}
          >
            <Text style={styles.errorRetryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      )}
      {loadError && !indexingFile && (
        <View style={styles.errorCard} testID="kb-load-error-card" accessibilityRole="alert">
          <Icon name="alert-triangle" size={16} color={colors.error} />
          <View style={styles.errorTextWrap}>
            <Text style={styles.errorTitle} numberOfLines={2}>Couldn't load documents</Text>
            <Text style={styles.errorMessage} numberOfLines={3} testID="kb-load-error-message">{loadError}</Text>
          </View>
          <TouchableOpacity
            style={[styles.errorRetry, hitTarget]}
            testID="kb-load-retry"
            accessibilityRole="button"
            accessibilityLabel="Retry loading documents"
            accessibilityState={{ disabled: isLoading }}
            onPress={() => { void loadKbDocs(); }}
            disabled={isLoading}
          >
            <Text style={styles.errorRetryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      )}

      {isLoading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : kbDocs.length === 0 ? (
        loadError ? null : (
          <View style={styles.centered}>
            <EmptyState icon="file-text" title="No documents yet" body="Add a PDF, Word or text file, or create a text file in Atlantis. Atlantis reads it on this phone and answers from it." action={{ label: 'Add Document', onPress: () => setAddOpen(true), disabled: isPicking }} testID="kb-empty" />
          </View>
        )
      ) : (
        <FlatList
          data={kbDocs}
          renderItem={renderDoc}
          keyExtractor={(item) => String(item.id)}
          style={styles.list}
          contentContainerStyle={[styles.listContent, wide.column]}
          showsVerticalScrollIndicator={false}
        />
      )}
      <AddProjectDocumentMenu visible={addOpen} onClose={() => setAddOpen(false)} onPickFiles={() => { void pickAndIndex(); }} onCreate={(name) => navigation.navigate('ProjectDocument', { projectId, name })} />
    </SafeAreaView>
  );
};