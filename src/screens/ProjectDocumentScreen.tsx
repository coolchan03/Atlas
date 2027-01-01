import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, ScrollView, Text, TextInput, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { PaneLayout } from '../components/PaneLayout';
import { TWO_PANE_MIN_WIDTH } from '../layout/panePlanner';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import { SPACING } from '../constants';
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
import { exportTextDocument } from '../projects/projectDocumentExport';
import { ConnectButton } from '../connect/ConnectButton';

type RouteProps = RouteProp<RootStackParamList, 'ProjectDocument'>;

/** Saves the document's text as a Markdown file where the person chooses. */
function ExportDocumentButton({ name, text, disabled, styles, colors }: { name: string; text: string; disabled?: boolean; styles: any; colors: any }) {
  const off = !!disabled || !text.trim();
  const onPress = () => {
    void exportTextDocument(name, text)
      .then((saved) => { if (saved) Alert.alert('Exported', `"${saved}" was saved where you chose.`); })
      .catch((e) => Alert.alert('Could not export', whatToTry(e)));
  };
  return (
    <TouchableOpacity disabled={off} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Export this document" accessibilityState={{ disabled: off }} testID="project-doc-export" onPress={onPress}>
      <Icon name="download" size={20} color={off ? colors.textMuted : colors.text} />
    </TouchableOpacity>
  );
}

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
  const insets=useSafeAreaInsets();
  const [text,setText]=useState('');
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [fullscreen,setFullscreen]=useState(false);
  useEffect(()=>{
    let active=true;
    if(params.docId===undefined){setError('Document unavailable.');setLoading(false);return;}
    ragService.readDocumentText(params.projectId,params.docId).then(value=>{if(active)setText(value);})
      .catch(()=>{if(active)setError('Could not open this protected document.');})
      .finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[params.projectId,params.docId]);
  const title=params.name||'Protected document';
  return <SafeAreaView style={styles.container} edges={fullscreen?[]:['top','bottom']}>
    {!fullscreen && <View style={styles.header}>
      <TouchableOpacity onPress={()=>navigation.goBack()} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Back"><Icon name="arrow-left" size={20} color={colors.text}/></TouchableOpacity>
      <Text style={styles.title} numberOfLines={1} accessibilityRole="header">{title}</Text>
      <TouchableOpacity onPress={()=>setFullscreen(true)} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Full screen" testID="project-doc-fullscreen-reader">
        <Icon name="maximize-2" size={20} color={colors.text}/>
      </TouchableOpacity>
      <ExportDocumentButton name={title} text={text} disabled={loading || !!error} styles={styles} colors={colors} />
      <ConnectButton />
    </View>}
    {!fullscreen && <Text style={[styles.meta, styles.metaNote]}>Encrypted extracted text. The original file is not retained in this vault.</Text>}
    {fullscreen && <View style={[styles.fullscreenBar, { paddingTop: insets.top + SPACING.sm, paddingRight: Math.max(insets.right, SPACING.lg) }]}>
      <Text style={styles.fullscreenTitle} numberOfLines={1}>{title}</Text>
      <TouchableOpacity onPress={()=>setFullscreen(false)} style={styles.fullscreenExit} accessibilityRole="button" accessibilityLabel="Exit full screen" testID="project-doc-exit-fullscreen-reader">
        <Icon name="minimize-2" size={20} color={colors.text}/>
      </TouchableOpacity>
    </View>}
    {loading?<View style={styles.centered}><ActivityIndicator color={colors.primary}/></View>:error?<ErrorState message={error} />:<View style={[styles.readerWrap, fullscreen && { paddingBottom: Math.max(insets.bottom, SPACING.lg) }]}><DocumentReadView text={text} initialFormatted/></View>}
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

/** Loading, saving and unsaved-draft state of the document editor. */
function useProjectDocumentEditor(params: RouteProps['params']) {
  const navigation = useNavigation<any>();
  const { projectId, docId } = params;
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
  const historyKey = `${projectId}:${docId ?? 'new'}`;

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
  }, [projectId, docId, retry, restored]);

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
  return { projectId, docId, name, setName, text, setText, loading, saving, loadError, retry, setRetry, dirty, historyKey, save, back };
}

/** Editor tools and text pane shown on a normal (not full-screen) project document. */
function DocumentEditorBody({ editor, docId, projectId, wide, preview, setPreview, toolsOpen, setToolsOpen, entryOpen, setEntryOpen }: {
  editor: ReturnType<typeof useProjectDocumentEditor>; docId: number | undefined; projectId: string; wide: boolean;
  preview: boolean; setPreview: React.Dispatch<React.SetStateAction<boolean>>;
  toolsOpen: boolean; setToolsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  entryOpen: boolean; setEntryOpen: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { name, text } = editor;
  const draftTools = <DraftTools projectId={projectId} historyKey={editor.historyKey} topic={name} text={text} />;
  const keyboardBehavior = Platform.OS === 'android' ? 'height' : 'padding';
  return (
    <DocumentPanes wide={wide} tools={draftTools}>
      <KeyboardAvoidingView style={styles.content} behavior={keyboardBehavior}>
        <Text style={styles.label}>Name</Text>
        <TextInput value={name} onChangeText={editor.setName} placeholder="e.g. Current Progress" placeholderTextColor={colors.textMuted} style={styles.nameInput} testID="project-doc-name" accessibilityLabel="Document name" />
        <View style={styles.modeRow}>
          <Text style={styles.label}>Text</Text>
          <View style={styles.modeActions}>
            {!wide && <Button title={toolsOpen ? 'Hide draft tools' : 'Draft tools'} size="small" variant="ghost" onPress={() => setToolsOpen(v => !v)} testID="project-doc-tools-toggle" />}
            <Button title={preview ? 'Edit text' : 'Preview'} size="small" variant="ghost" onPress={() => setPreview(v => !v)} testID="project-doc-preview" />
          </View>
        </View>
        <DocumentDictationBar projectId={projectId} text={text} saving={editor.saving} onDictated={editor.setText} />
        {isResearchNotebook(text) && <Button title="Add research entry" variant="outline" size="small" disabled={editor.saving} onPress={() => setEntryOpen(true)} testID="project-doc-add-research-entry" />}
        {entryOpen && <NotebookEntryEditor projectId={projectId} documentId={docId} text={text} onAdd={next => { editor.setText(next); setEntryOpen(false); }} onClose={() => setEntryOpen(false)} />}
        {preview ? <DocumentReadView text={text} initialFormatted />
          : <TextInput value={text} onChangeText={editor.setText} multiline placeholder="Write what every chat in this project should know." placeholderTextColor={colors.textMuted} style={styles.bodyInput} testID="project-doc-text" accessibilityLabel="Document text" />}
        {!wide && toolsOpen && <View testID="project-doc-tools-inline">{draftTools}</View>}
        <Text style={styles.meta}>Every chat in this project reads this document. Protected projects keep it encrypted.</Text>
      </KeyboardAvoidingView>
    </DocumentPanes>
  );
}

/** Full-screen text editor with a preview toggle and safe-area-aware exit bar. */
function FullscreenDocumentEditor({ name, text, onChangeText, preview, onTogglePreview, onExit }: {
  name: string; text: string; onChangeText: (text: string) => void; preview: boolean; onTogglePreview: () => void; onExit: () => void;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const keyboardBehavior = Platform.OS === 'android' ? 'height' : 'padding';
  return (
    <KeyboardAvoidingView style={styles.fullscreenRoot} behavior={keyboardBehavior}>
      <View style={[styles.fullscreenBar, { paddingTop: insets.top + SPACING.sm, paddingRight: Math.max(insets.right, SPACING.lg) }]}>
        <Text style={styles.fullscreenTitle} numberOfLines={1}>{name || 'Shared document'}</Text>
        <Button title={preview ? 'Edit text' : 'Preview'} size="small" variant="ghost" onPress={onTogglePreview} testID="project-doc-preview-fullscreen" />
        <TouchableOpacity onPress={onExit} style={styles.fullscreenExit} accessibilityRole="button" accessibilityLabel="Exit full screen" testID="project-doc-exit-fullscreen">
          <Icon name="minimize-2" size={20} color={colors.text} />
        </TouchableOpacity>
      </View>
      {preview ? (
        <View style={[styles.readerWrap, { paddingBottom: Math.max(insets.bottom, SPACING.lg) }]}>
          <DocumentReadView text={text} initialFormatted />
        </View>
      ) : (
        <TextInput value={text} onChangeText={onChangeText} multiline placeholder="Write what every chat in this project should know."
          placeholderTextColor={colors.textMuted} style={[styles.fullscreenInput, { marginBottom: Math.max(insets.bottom, SPACING.lg) }]} testID="project-doc-text-fullscreen" accessibilityLabel="Document text" />
      )}
    </KeyboardAvoidingView>
  );
}

function ProjectDocumentEditor({ params }: { params: RouteProps['params'] }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const editor = useProjectDocumentEditor(params);
  const { projectId, docId, name, text, loading, loadError } = editor;
  const [preview, setPreview] = useState(false);
  // Phones keep the draft tools behind a button, so the document text fills the window.
  const [toolsOpen, setToolsOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [entryOpen, setEntryOpen] = useState(false);
  // Wide windows move the draft tools into a second pane beside the document; phones keep them behind a button.
  const { width } = useWindowDimensions();
  const wide = width >= TWO_PANE_MIN_WIDTH;

  return (
    <SafeAreaView style={styles.container} edges={fullscreen ? [] : ['top', 'bottom']}>
      {!fullscreen && <View style={styles.header}>
        <TouchableOpacity onPress={editor.back} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Back">
          <Icon name="arrow-left" size={20} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.title} numberOfLines={1} accessibilityRole="header">{docId === undefined ? 'New shared document' : 'Shared document'}</Text>
        <TouchableOpacity onPress={() => setFullscreen(true)} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Full screen" testID="project-doc-fullscreen">
          <Icon name="maximize-2" size={20} color={colors.text} />
        </TouchableOpacity>
        <ExportDocumentButton name={name} text={text} disabled={loading || !!loadError || editor.saving} styles={styles} colors={colors} />
        <Button title="Save" size="small" onPress={editor.save} loading={editor.saving} disabled={loading || !!loadError || !editor.dirty || !name.trim() || !text.trim() || editor.saving} testID="project-doc-save" />
        <ConnectButton title="Shared document" />
      </View>}
      {loading ? (
        <View style={styles.centered}><ActivityIndicator color={colors.primary} /></View>
      ) : loadError ? (
        <View style={styles.centered}>
          <ErrorState message={loadError} retry={{ onPress: () => editor.setRetry(v => v + 1) }} testID="project-doc-retry" />
        </View>
      ) : fullscreen ? (
        <FullscreenDocumentEditor name={name} text={text} onChangeText={editor.setText} preview={preview}
          onTogglePreview={() => setPreview(v => !v)} onExit={() => setFullscreen(false)} />
      ) : (
        <DocumentEditorBody editor={editor} docId={docId} projectId={projectId} wide={wide} preview={preview}
          setPreview={setPreview} toolsOpen={toolsOpen} setToolsOpen={setToolsOpen} entryOpen={entryOpen} setEntryOpen={setEntryOpen} />
      )}
    </SafeAreaView>
  );
}
