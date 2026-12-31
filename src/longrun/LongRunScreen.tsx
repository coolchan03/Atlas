import React from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NavigationRouteContext, useNavigation } from '@react-navigation/native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { Button } from '../components/Button';
import { useWideLayout } from '../hooks/useWideLayout';
import { documentService } from '../services/documentService';
import { useProjectStore } from '../stores/projectStore';
import { askLongRun, cancelLongRun, editLongRun, exportLongRun, FULL_DOC_READ_CHARS, pauseLongRun, projectDocuments, removeLongRun, resumeLongRun, retryFailedLongRun, saveLongRunDraft, startLongRun, steerLongRun, type LongDoc } from './service';
import { atlasFolder, listFolder, pickFolder, type FolderListing } from './folder';
import { useLongRuns } from './store';
import type { LongJob } from './types';
import { LongRunActivity } from './LongRunActivity';
import { LongRunPlan } from './LongRunPlan';
import { LongRunPrivacyOptions } from './LongRunPrivacyOptions';
import { RecentChips } from '../components/RecentChips';
import { useKept, useKeptText } from '../drafts/keptText';

/** One finished run's own box: ask a question of its summaries. The answer is written into the run's chat. */
const AskBox: React.FC<{ job: LongJob; onError: (m: string) => void }> = ({ job, onError }) => {
  const { colors } = useTheme();
  const [question, setQuestion] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [answer, setAnswer] = React.useState('');
  const ask = async () => {
    setBusy(true);
    try { setAnswer(await askLongRun(job.id, question)); setQuestion(''); } catch (e: any) { onError(String(e?.message || e)); }
    setBusy(false);
  };
  return (
    <View style={{ gap: SPACING.sm }}>
      <TextInput value={question} onChangeText={setQuestion} testID="longrun-ask-input" placeholder="Ask about these results" placeholderTextColor={colors.textMuted}
        style={[styles.askInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]} />
      <Button title={busy ? 'Looking…' : 'Ask'} size="small" variant="outline" onPress={() => { void ask(); }} disabled={busy || !question.trim()} testID="longrun-ask" />
      {!!answer && <Text selectable style={{ color: colors.text, ...TYPOGRAPHY.bodySmall }} testID="longrun-answer">{answer}</Text>}
    </View>
  );
};

const MAX_CHARS = FULL_DOC_READ_CHARS;
const megabytes = (bytes: number): string => `${(bytes / 1_000_000).toFixed(1)} MB`;
const HOW = [
  'Choose a folder of documents (or pick files, or a project).',
  'Say what to do with each one.',
  'Tap Save draft to keep the plan for later, or Start to begin. Results appear as they finish.',
  'When it finishes, one report file is saved in the same folder.',
];
const IDEAS = ['Summarize each in plain English, quoting the key clauses', 'List every obligation, deadline and penalty', 'Explain what changes for an ordinary person'];

const statusLine = (job: LongJob): string => {
  const done = job.units.filter((u) => job.results[u.id]).length;
  if (job.savedDraft) return `Saved draft: ${job.units.length} documents`;
  const word = job.status === 'running' ? 'Running' : job.status === 'paused' ? 'Paused' : job.status === 'done' ? 'Finished' : 'Cancelled';
  return `${word}: ${done} of ${job.units.length} documents`;
};

/** Start a long run over many documents, and see the runs: pause, resume, cancel, or open the chat where the results appear. The work lives in ./service. */
export const LongRunScreen: React.FC = () => {
  const { colors } = useTheme();
  const wide = useWideLayout(760);
  const navigation = useNavigation<any>();
  const jobs = useLongRuns((s) => s.jobs);
  const allProjects = useProjectStore((s) => s.projects);
  const projects = React.useMemo(() => allProjects.filter((p) => !p.pinVerifier), [allProjects]);
  const server = React.useMemo(() => { try { return !!require('../study/remoteAsk').remoteActive(); } catch { return false; } }, []);
  const [docs, setDocs] = React.useState<Array<{ name: string; text: string; sourceProjectId?: string }>>([]);
  const [folder, setFolder] = React.useState<FolderListing | null>(null);
  const [typedPath, setTypedPath] = React.useState('');
  const starter = (React.useContext(NavigationRouteContext)?.params as { starter?: string } | undefined)?.starter;
  const [instruction, setInstruction] = useKeptText('longrun-instruction', starter);
  const [privateRun, setPrivate] = React.useState(false);
  const [powerPause, setPowerPause] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const editingJob = jobs.find(j => j.id === editingId);
  const permissions = formPermissions({ docs: docs.length, folder: !!folder, instruction, busy: !!busy });
  const resetForm = () => { setDocs([]); setFolder(null); setInstruction(''); setTypedPath(''); setEditingId(null); setPrivate(false); setPowerPause(false); };
  const openEdit = (job: LongJob) => {
    const load = () => { setEditingId(job.id); setInstruction(job.instruction); setDocs([]); setFolder(null); setTypedPath(''); setPrivate(!!job.privateRun); setPowerPause(!!job.pauseOnPowerPressure); setError(null); };
    if (instruction.trim() || docs.length || folder) Alert.alert('Replace unsaved form?', 'Save your current plan first if you want to keep it.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Edit run', onPress: load }]);
    else load();
  };

  const choose = async () => {
    setError(null);
    const { pick, types, isErrorWithCode, errorCodes } = require('@react-native-documents/picker');
    try {
      const files = await pick({ type: [types.allFiles], mode: 'import', allowMultiSelection: true });
      const read: Array<{ name: string; text: string }> = [];
      for (let i = 0; i < files.length; i += 1) {
        const name = files[i].name ?? `document ${i + 1}`;
        setBusy(`Opening ${i + 1} of ${files.length}: ${name}`);
        read.push({ name, text: await documentService.textFromPicked(files[i].uri, name, MAX_CHARS) });
      }
      setDocs((d) => [...d, ...read]);
    } catch (e: any) {
      if (!(isErrorWithCode?.(e) && e.code === errorCodes.OPERATION_CANCELED)) setError(String(e?.message || e));
    }
    setBusy(null);
  };

  const loadFolder = async (open: () => Promise<FolderListing | null>) => {
    setError(null); setBusy('Looking through the folder…');
    try { const found = await open(); if (found) setFolder(found); } catch (e: any) { setError(String(e?.message || e)); }
    setBusy(null);
  };

  const fromProject = async (projectId: string) => {
    setError(null); setBusy('Opening the project documents…');
    try {
      const found = await projectDocuments(projectId);
      if (!found.length) setError('There are no documents in that project (or it is locked).');
      else setDocs((d) => [...d, ...found]);
    } catch (e: any) { setError(String(e?.message || e)); }
    setBusy(null);
  };



  const start = async (draft = false) => {
    if (busy) return;
    setError(null); setBusy('Preparing long run…');
    try {
      const all: LongDoc[] = [...docs, ...(folder?.files ?? []).map((f) => ({ name: f.name, path: f.path, size: f.size }))];
      const options = { folder: folder?.dir, privateRun, pauseOnPowerPressure: powerPause };
      if (editingId) {
        await editLongRun(editingId, { instruction, folder: folder?.dir, pauseOnPowerPressure: powerPause }, all);
      } else {
        const create = draft ? saveLongRunDraft : startLongRun;
        const { conversationId } = await create(instruction, all, options);
        if (conversationId) navigation.navigate('Chat', { conversationId });
      }
      useKept.getState().remember('longrun', instruction);
      resetForm();
    } catch (e: any) { setError(String(e?.message || e)); }
    finally { setBusy(null); }
  };

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Long run" />
      <ScrollView contentContainerStyle={[styles.body, wide.column]} keyboardShouldPersistTaps="handled">
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="longrun-howto">
          <Text style={{ color: colors.text, ...TYPOGRAPHY.h3 }}>How it works</Text>
          {HOW.map((line, i) => <Text key={line} style={{ color: colors.textSecondary, ...TYPOGRAPHY.bodySmall }}>{`${i + 1}. ${line}`}</Text>)}
          <Text style={{ color: colors.textMuted, ...TYPOGRAPHY.bodySmall }}>If the app is closed it stops where it was and carries on when you tap Resume. Keep the phone on charge: long runs use a lot of battery.</Text>
        </View>
        {editingJob && <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={{ color: colors.text, ...TYPOGRAPHY.h3 }}>Editing saved run</Text>
          <Text style={{ color: colors.textSecondary, ...TYPOGRAPHY.bodySmall }}>{`${editingJob.units.length} existing documents will be kept. Add documents below or remove pending ones in the task plan. Changing the task affects future work; earlier results keep their original task.`}</Text>
          <Button title="Cancel editing" size="small" variant="ghost" onPress={resetForm} disabled={!!busy} testID="longrun-edit-cancel" />
        </View>}
        <Button title={docs.length ? 'Add more documents' : 'Choose documents'} variant="outline" onPress={() => { void choose(); }} disabled={!!busy} testID="longrun-choose" />
        <View style={styles.row}>
          <Button title={folder ? 'Choose another folder' : 'Choose a folder'} variant="outline" onPress={() => { void loadFolder(pickFolder); }} disabled={!!busy} testID="longrun-folder" />
          <Button title="Atlas folder" variant="outline" onPress={() => { void loadFolder(atlasFolder); }} disabled={!!busy} testID="longrun-atlas-folder" />
        </View>
        <TextInput value={typedPath} onChangeText={setTypedPath} autoCapitalize="none" autoCorrect={false} testID="longrun-path" placeholder="Or type a folder path" placeholderTextColor={colors.textMuted} onSubmitEditing={() => { void loadFolder(() => listFolder(typedPath.trim())); }}
          style={[styles.askInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]} />
        {!!typedPath.trim() && <Button title="Use this path" size="small" variant="outline" onPress={() => { void loadFolder(() => listFolder(typedPath.trim())); }} disabled={!!busy} testID="longrun-use-path" />}
        {folder && (
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="longrun-folder-summary">
            <Text style={{ color: colors.text, ...TYPOGRAPHY.body }} numberOfLines={2}>{folder.dir}</Text>
            <Text style={{ color: colors.textSecondary, ...TYPOGRAPHY.bodySmall }} testID="longrun-folder-count">{`${folder.files.length} documents, ${megabytes(folder.files.reduce((n, f) => n + f.size, 0))}. Each is opened when its turn comes.`}</Text>
            {folder.files.slice(0, 5).map((f) => <Text key={f.path} style={{ color: colors.textMuted, ...TYPOGRAPHY.bodySmall }} numberOfLines={1}>{f.name}</Text>)}
            {folder.files.length > 5 && <Text style={{ color: colors.textMuted, ...TYPOGRAPHY.bodySmall }}>{`and ${folder.files.length - 5} more`}</Text>}
            {folder.leftOut > 0 && <Text style={{ color: colors.error, ...TYPOGRAPHY.bodySmall }} testID="longrun-folder-leftout">{`${folder.leftOut} more are not included (the limit is ${folder.files.length} for one run). Run the rest in a second run.`}</Text>}
          </View>
        )}
        {projects.length > 0 && (
          <View style={styles.chips}>
            <Text style={{ color: colors.textMuted, ...TYPOGRAPHY.bodySmall }}>Or use every document in a project:</Text>
            {projects.map((p) => (
              <TouchableOpacity key={p.id} onPress={() => { void fromProject(p.id); }} disabled={!!busy} style={[styles.chip, { borderColor: colors.border }]} accessibilityRole="button" accessibilityLabel={`Use the documents of ${p.name}`} testID={`longrun-project-${p.id}`}>
                <Text style={{ color: colors.primary, ...TYPOGRAPHY.bodySmall }}>{p.name}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
        {server && !privateRun && <Text style={{ color: colors.textMuted, ...TYPOGRAPHY.bodySmall }} testID="longrun-server">A server model is chosen for chat, so it will write this run and your phone stays cool. The app still has to stay open.</Text>}
        {!!busy && <Text style={{ color: colors.textMuted, ...TYPOGRAPHY.bodySmall }} testID="longrun-busy">{busy}</Text>}
        {docs.map((d, i) => <Text key={`${i}-${d.name}`} style={{ color: colors.text, ...TYPOGRAPHY.bodySmall }} testID={`longrun-doc-${i}`}>{`${d.name} (${Math.round(d.text.length / 1000)}k characters)`}</Text>)}
        <TextInput value={instruction} onChangeText={setInstruction} multiline testID="longrun-instruction" placeholder="What should be done with each document?" placeholderTextColor={colors.textMuted}
          style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]} />
        <RecentChips list="longrun" onPick={setInstruction} />
        <View style={styles.chips}>
          {IDEAS.map((idea) => (
            <TouchableOpacity key={idea} onPress={() => setInstruction(idea)} style={[styles.chip, { borderColor: colors.border }]} accessibilityRole="button" accessibilityLabel={idea}>
              <Text style={{ color: colors.primary, ...TYPOGRAPHY.bodySmall }}>{idea}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {!!error && <Text style={{ color: colors.error, ...TYPOGRAPHY.bodySmall }} testID="longrun-error">{error}</Text>}
        <LongRunPrivacyOptions privateRun={privateRun} setPrivate={setPrivate} powerPause={powerPause} setPowerPause={setPowerPause} lockPrivacy={!!editingId} />
        {editingId ? <Button title="Save changes" onPress={() => { void start(true); }} disabled={!!busy || !editingJob} testID="longrun-save-edit" /> : <>
          <Button title="Save draft" variant="outline" onPress={() => { void start(true); }} disabled={!permissions.save} testID="longrun-save-draft" />
          <Button title="Start long run" onPress={() => { void start(); }} disabled={!permissions.start} testID="longrun-start" />
        </>}
        {jobs.map(job => <RunCard key={job.id} job={job} busy={!!busy} editing={editingId === job.id} onOpen={conversationId => navigation.navigate('Chat', { conversationId })} onEdit={openEdit} onError={setError} />)}
      </ScrollView>
    </SafeAreaView>
  );
};

interface RunCardProps {
  job: LongJob; busy: boolean; editing: boolean; onOpen: (id: string) => void; onEdit: (job: LongJob) => void; onError: (message: string) => void;
}
function formPermissions(form: { docs: number; folder: boolean; instruction: string; busy: boolean }) {
  const documents = form.docs > 0 || form.folder;
  const instruction = !!form.instruction.trim();
  return { save: !form.busy && (documents || instruction), start: !form.busy && documents && instruction };
}
function RunResultActions({ job, save }: { job: LongJob; save: () => Promise<void> }) {
  return <>
              {job.status === 'done' && job.units.some((u) => job.results[u.id]?.error) && <Button title="Retry failed" size="small" variant="outline" onPress={() => retryFailedLongRun(job.id)} testID="longrun-retry" />}
              {job.status === 'done' && !job.activity && !job.privateRun && <Button title={job.reportPath ? 'Share report' : 'Save as Word'} size="small" variant="outline" onPress={() => { void save(); }} testID="longrun-export" />}
              {(job.savedDraft || job.status === 'done' || job.status === 'cancelled') && !job.activity && <Button title="Remove" size="small" variant="ghost" onPress={() => removeLongRun(job.id)} testID="longrun-remove" />}
  </>;
}
/** New instructions for a running or paused run, applied at the next safe checkpoint. */
const SteerBox: React.FC<{ job: LongJob; onError: (m: string) => void }> = ({ job, onError }) => {
  const { colors } = useTheme();
  const [text, setText] = React.useState('');
  const send = () => {
    if (!steerLongRun(job.id, text)) { onError('This run cannot accept steering right now.'); return; }
    setText('');
  };
  return (
    <View style={{ gap: SPACING.xs }} testID={`longrun-steer-${job.id}`}>
      <TextInput value={text} onChangeText={setText} testID="longrun-steer-input" placeholder="Add an instruction for the next checkpoint" placeholderTextColor={colors.textMuted}
        style={[styles.askInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]} />
      <Button title="Send instruction" size="small" variant="outline" onPress={send} disabled={!text.trim()} testID="longrun-steer-button" />
      {!!job.steering?.length && <Text style={{ color: colors.textSecondary, ...TYPOGRAPHY.bodySmall }} testID="longrun-steer-queued">{`${job.steering.length} instruction${job.steering.length === 1 ? '' : 's'} waiting for the next checkpoint.`}</Text>}
      {!!job.appliedSteering?.length && <Text style={{ color: colors.textMuted, ...TYPOGRAPHY.bodySmall }} testID="longrun-steer-applied">{`Applied: ${job.appliedSteering.slice(-1)[0]}`}</Text>}
    </View>
  );
};

function RunControls({ job, busy, editing, onOpen, onEdit, save }: Omit<RunCardProps, 'onError'> & { save: () => Promise<void> }) {
  return (
    <View style={styles.row}>
              {!job.privateRun && !!job.conversationId && <Button title="Open chat" size="small" variant="outline" onPress={() => onOpen(job.conversationId)} testID="longrun-open" />}
              {job.status === 'running' && <Button title="Pause & save" size="small" variant="outline" onPress={() => pauseLongRun(job.id)} testID="longrun-pause" />}
              {job.status === 'paused' && <>
                <Button title={job.savedDraft ? 'Start saved run' : 'Resume'} size="small" onPress={() => resumeLongRun(job.id)} disabled={!!busy || !job.instruction.trim() || !job.units.length || editing} testID="longrun-resume" />
                <Button title="Edit plan" size="small" variant="outline" onPress={() => onEdit(job)} disabled={!!busy} testID={`longrun-edit-${job.id}`} />
              </>}
              {(job.status === 'running' || job.status === 'paused') && <Button title="Cancel" size="small" variant="danger" onPress={() => cancelLongRun(job.id)} testID="longrun-cancel" />}
              <RunResultActions job={job} save={save} />
            </View>
  );
}
function RunCard({ job, busy, editing, onOpen, onEdit, onError }: RunCardProps) {
  const { colors } = useTheme();
  const save = async () => {
    try { await exportLongRun(job.id); } catch (e: any) { onError(`Could not save the Word document: ${String(e?.message || e)}`); }
  };
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} testID={`longrun-job-${job.id}`}>
            <Text style={{ color: colors.text, ...TYPOGRAPHY.body }} numberOfLines={2}>{job.instruction || 'Untitled draft'}</Text>
            {!!job.reportPath && <Text style={{ color: colors.text, ...TYPOGRAPHY.bodySmall }} numberOfLines={2} testID="longrun-report-path">{`Report saved: ${job.reportPath}`}</Text>}
            {!!job.folder && <Text style={{ color: colors.textMuted, ...TYPOGRAPHY.bodySmall }} numberOfLines={1}>{job.folder}</Text>}
            <Text style={{ color: colors.textSecondary, ...TYPOGRAPHY.bodySmall }} testID="longrun-status">{statusLine(job)}</Text>
            <LongRunActivity job={job} />
            <LongRunPlan job={job} />
            {!!job.note && <Text style={{ color: colors.textMuted, ...TYPOGRAPHY.bodySmall }}>{job.note}</Text>}
            <RunControls job={job} busy={busy} editing={editing} onOpen={onOpen} onEdit={onEdit} save={save} />
            {(job.status === 'running' || job.status === 'paused') && <SteerBox job={job} onError={onError} />}
            {job.status === 'done' && <AskBox job={job} onError={onError} />}
          </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: SPACING.sm, padding: SPACING.md, minHeight: 72, textAlignVertical: 'top' },
  card: { borderWidth: 1, borderRadius: SPACING.md, padding: SPACING.md, gap: SPACING.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  chip: { borderWidth: 1, borderRadius: SPACING.sm, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, maxWidth: '100%', flexShrink: 1 },
  askInput: { ...TYPOGRAPHY.bodySmall, borderWidth: 1, borderRadius: SPACING.sm, padding: SPACING.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
});
