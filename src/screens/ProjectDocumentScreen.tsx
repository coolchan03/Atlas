import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, ScrollView, Text, TextInput, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { PaneLayout } from '../components/PaneLayout';
import { TWO_PANE_MIN_WIDTH } from '../layout/panePlanner';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import { Button } from '../components/Button';
import { DocumentReadView } from '../components/DocumentReadView';
import { ProjectPinGate } from '../components/ProjectPinGate';
import { useProjectStore } from '../stores/projectStore';
import { isProtectedProjectUnlocked } from '../stores/protectionState';
import { ragService } from '../services/rag';
import { RESEARCH_NOTEBOOK_TEMPLATE } from '../services/researchNotebook';
import { isResearchNotebook } from '../services/notebookEntries';
import { NotebookEntryEditor } from '../components/NotebookEntryEditor';
import type { RootStackParamList } from '../navigation/types';
import { createStyles } from './ProjectDocumentScreen.styles';
import { DocumentDictationBar } from '../components/DocumentDictationBar';
import { whatToTry } from '../utils/whatToTry';
import { DraftTools } from '../writing/DraftTools';
import { useDraftHistory } from '../writing/draftHistoryStore';
import { ErrorState } from '../components/ErrorState';
import { documentDraftKey, forgetDraft, keepDraft, useDocumentDrafts } from '../writing/documentDrafts';

type RouteProps = RouteProp<RootStackParamList, 'ProjectDocument'>;

/**
 * Read and edit one of a project's shared documents (for example "Current Progress"), or
 * write a new one. Every chat in the project reads these, and agents can update them too.
 */
export const ProjectDocumentScreen: React.FC = () => {
  const params = useRoute<RouteProps>().params;
  const project=useProjectStore(s=>s.getProject(params.projectId));
  if(project?.pinVerifier&&!isProtectedProjectUnlocked(params.projectId))return <ProjectPinGate projectId={params.projectId}/>;
  if(params.readOnly)return <ProtectedDocumentReader key={JSON.stringify([params.projectId,params.docId])} params={params}/>;
  return <ProjectDocumentEditor key={JSON.stringify([params.projectId, params.docId, params.name, params.template])} params={params} />;
};

function ProtectedDocumentReader({params}:{params:RouteProps['params']}){
  const navigation=useNavigation<any>();
  const {colors}=useTheme();
  const styles=useThemedStyles(createStyles);
  const [text,setText]=useState('');
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  useEffect(()=>{
    let active=true;
    if(params.docId===undefined){setError('Document unavailable.');setLoading(false);return;}
    ragService.readDocumentText(params.projectId,params.docId).then(value=>{if(active)setText(value);})
      .catch(()=>{if(active)setError('Could not open this protected document.');})
      .finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[params.projectId,params.docId]);
  return <SafeAreaView style={styles.container} edges={['top','bottom']}>
    <View style={styles.header}>
      <TouchableOpacity onPress={()=>navigation.goBack()} style={styles.backButton} accessibilityLabel="Back"><Icon name="arrow-left" size={20} color={colors.text}/></TouchableOpacity>
      <Text style={styles.title} numberOfLines={1}>{params.name||'Protected document'}</Text>
    </View>
    <Text style={styles.meta}>Encrypted extracted text. The original file is not retained in this vault.</Text>
    {loading?<View style={styles.centered}><ActivityIndicator color={colors.primary}/></View>:error?<ErrorState message={error} />:<DocumentReadView text={text} initialFormatted/>}
  </SafeAreaView>;
}
/** Wide windows: the document editor is pane 0 and the draft tools pane 1. Phones show one pane. */
function DocumentPanes({ wide, tools, children }: { wide: boolean; tools: React.ReactNode; children: React.ReactNode }) {
  const styles = useThemedStyles(createStyles);
  return (
    <PaneLayout panes={wide ? 2 : 1}>
      {children}
      {wide && <ScrollView style={styles.content} testID="project-doc-tools-pane" keyboardShouldPersistTaps="handled">{tools}</ScrollView>}
    </PaneLayout>
  );
}

/** Phones keep the draft tools inline under the editor; wide windows render them in their own pane instead. */
function InlineDraftTools({ wide, children }: { wide: boolean; children: React.ReactNode }) {
  if (wide) return null;
  return <>{children}</>;
}

/** What the editor opens with: the unsaved draft from before a tab switch, or the document as named (or a template). */
function startingDraft(params: RouteProps['params'], draftKey: string) {
  const saved = useDocumentDrafts.getState().drafts[draftKey];
  const plainName = (params.name ?? '').replace(/\.md$/i, '');
  return {
    restored: !!saved,
    name: saved?.name ?? plainName,
    text: saved?.text ?? (params.docId === undefined && params.template === 'research-notebook' ? RESEARCH_NOTEBOOK_TEMPLATE : ''),
    original: saved?.original ?? { name: plainName, text: '' },
  };
}

function ProjectDocumentEditor({ params }: { params: RouteProps['params'] }) {
  const navigation = useNavigation<any>();
  const { projectId, docId } = params;
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  // Edits made before this document's tab was switched away wait in the draft store and come back here.
  const draftKey = documentDraftKey(projectId, docId);
  const [start] = useState(() => startingDraft(params, draftKey));
  const restored = start.restored;
  const [name, setName] = useState(start.name);
  const [text, setText] = useState(start.text);
  const [original, setOriginal] = useState(start.original);
  const [loading, setLoading] = useState<boolean>(docId !== undefined && !restored);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [loadError, setLoadError] = useState('');
  const [retry, setRetry] = useState(0);
  const [preview, setPreview] = useState(false);
  const historyKey = `${projectId}:${docId ?? 'new'}`;

  const [entryOpen, setEntryOpen] = useState(false);
  // Wide windows move the draft tools into a second pane beside the document; phones keep them inline.
  const { width } = useWindowDimensions();
  const wide = width >= TWO_PANE_MIN_WIDTH;
  const draftTools = <DraftTools projectId={projectId} historyKey={historyKey} topic={name} text={text} />;

  useEffect(() => {
    if (docId === undefined || (restored && retry === 0)) return;
    let active = true;
    setLoading(true);
    setLoadError('');
    ragService.readDocumentText(projectId, docId)
      .then(t => { if (active) { setText(t); setOriginal(o => ({ ...o, text: t })); } })
      .catch(() => { if (active) { setText(''); setLoadError('Could not open this document.'); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [projectId, docId, retry]);

  const dirty = name !== original.name || text !== original.text;
  useEffect(() => {
    if (loading || loadError) return;
    if (dirty) keepDraft(draftKey, { name, text, original });
    else forgetDraft(draftKey);
  }, [dirty, name, text, original, loading, loadError, draftKey]);
  const save = async () => {
    if (savingRef.current || loading || loadError || !name.trim() || !text.trim()) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await ragService.saveProjectNote({ projectId, name, text, mode: 'replace', replacesDocId: docId,
        createOnly: docId === undefined, expectedText: docId === undefined ? undefined : original.text });
      if (docId !== undefined) {
        // The version before this save is kept too, so the first save shows what it changed from. Same text is not kept twice.
        const history = useDraftHistory.getState();
        history.saveVersion(historyKey, original.text);
        history.saveVersion(historyKey, text);
      }
      forgetDraft(draftKey);
      navigation.goBack();
    } catch (e: any) {
      Alert.alert('Could not save', whatToTry(e));
    } finally { savingRef.current = false; setSaving(false); }
  };
  const back = () => {
    if (savingRef.current) return;
    if (!dirty || loadError) { navigation.goBack(); return; }
    Alert.alert('Discard changes?', 'Your changes to this document are not saved.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => { forgetDraft(draftKey); navigation.goBack(); } },
    ]);
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={back} style={styles.backButton} accessibilityLabel="Back">
          <Icon name="arrow-left" size={20} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.title} numberOfLines={1}>{docId === undefined ? 'New shared document' : 'Shared document'}</Text>
        <Button title="Save" size="small" onPress={save} loading={saving} disabled={loading || !!loadError || !dirty || !name.trim() || !text.trim() || saving} testID="project-doc-save" />
      </View>
      {loading ? (
        <View style={styles.centered}><ActivityIndicator color={colors.primary} /></View>
      ) : loadError ? (
        <View style={styles.centered}>
          <ErrorState message={loadError} retry={{ onPress: () => setRetry(v => v + 1) }} testID="project-doc-retry" />
        </View>
      ) : (
        <DocumentPanes wide={wide} tools={draftTools}>
        <KeyboardAvoidingView style={styles.content} behavior={Platform.OS === 'android' ? 'height' : 'padding'}>
          <Text style={styles.label}>Name</Text>
          <TextInput value={name} onChangeText={setName} placeholder="e.g. Current Progress" placeholderTextColor={colors.textMuted} style={styles.nameInput} testID="project-doc-name" />
          <View style={styles.modeRow}>
            <Text style={styles.label}>Text</Text>
            <Button title={preview ? 'Edit text' : 'Preview'} size="small" variant="ghost" onPress={() => setPreview(v => !v)} testID="project-doc-preview" />
          </View>
          <DocumentDictationBar projectId={projectId} text={text} saving={saving} onDictated={setText} />
          <InlineDraftTools wide={wide}>{draftTools}</InlineDraftTools>
          {isResearchNotebook(text) && <Button title="Add research entry" variant="outline" size="small" disabled={saving} onPress={()=>setEntryOpen(true)} testID="project-doc-add-research-entry"/>}
          {entryOpen && <NotebookEntryEditor projectId={projectId} documentId={docId} text={text} onAdd={next=>{setText(next);setEntryOpen(false);}} onClose={()=>setEntryOpen(false)}/>}
          {preview ? <DocumentReadView text={text} initialFormatted />
            : <TextInput value={text} onChangeText={setText} multiline placeholder="Write what every chat in this project should know." placeholderTextColor={colors.textMuted} style={styles.bodyInput} testID="project-doc-text" />}
          <Text style={styles.meta}>Every chat in this project reads this document. Protected projects keep it encrypted.</Text>
        </KeyboardAvoidingView>
        </DocumentPanes>
      )}
    </SafeAreaView>
  );
};
