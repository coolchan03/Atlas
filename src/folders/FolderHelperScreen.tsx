/**
 * Folder helper: pick a folder on the phone or on Windows, see what is in it, ask questions about its documents with
 * any model (they become a project), and tidy it up. A tidy-up is only a plan until the person presses Move files,
 * nothing is ever deleted, and the last tidy-up can be undone.
 */
import React, { useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useThemedStyles } from '../theme/useThemedStyles';
import type { ThemeColors } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { Button } from '../components/Button';
import { useAppStore } from '../stores/appStore';
import { useChatStore } from '../stores/chatStore';
import { completeSmallTask } from '../services/engines';
import { folderSummary, planTidy, topicPrompt, parseTopicPlan, kindOf, type FolderEntry, type Move } from './folderPlan';
import { applyMoves, canUndo, folderToProject, listEntries, pickAnyFolder, undoLastMoves, type PickedFolder } from './folderAccess';

const SHOWN = 30;

export const FolderHelperScreen: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const styles = useThemedStyles(createStyles);
  const navigation = useNavigation<any>();
  const [folder, setFolder] = useState<PickedFolder | null>(null);
  const [entries, setEntries] = useState<FolderEntry[]>([]);
  const [plan, setPlan] = useState<Move[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const run = async (label: string, job: () => Promise<void>) => {
    setBusy(label); setNote(null);
    try { await job(); } catch (e: any) { setNote(String(e?.message ?? e)); } finally { setBusy(null); }
  };
  const reload = async (dir: string) => setEntries(await listEntries(dir));

  const choose = () => run('Opening the folder', async () => {
    const picked = await pickAnyFolder();
    if (!picked) return;
    setFolder(picked); setPlan(null);
    await reload(picked.dir);
  });

  const ask = () => run('Reading the documents', async () => {
    const app = useAppStore.getState();
    const modelId = app.activeModelId ?? app.downloadedModels[0]?.id;
    if (!modelId) throw new Error('Download or pick a text model first.');
    const { projectId, summary } = await folderToProject(folder!.dir, folder!.label, (m) => setBusy(m));
    const id = useChatStore.getState().createConversation(modelId, `About ${folder!.label.split(/[\\/]/).pop()}`, projectId);
    setNote(summary);
    navigation.navigate('Chat', { conversationId: id, projectId });
  });

  const topics = () => run('Grouping by topic', async () => {
    const names = entries.filter((e) => !e.isDir && kindOf(e.name) === 'Documents').map((e) => e.name);
    if (names.length < 3) throw new Error('There are too few documents at the top of this folder to group by topic.');
    const reply = await completeSmallTask([{ id: `topics-${Date.now()}`, role: 'user', content: topicPrompt(names), timestamp: Date.now() }], 'Wait for the current reply to finish, then try again.');
    const moves = parseTopicPlan(reply, names);
    if (!moves.length) throw new Error('The model gave no usable grouping. Try again, or use a larger model.');
    setPlan(moves);
  });

  const move = () => Alert.alert('Move these files?', `${plan!.length} files will be moved into folders inside ${folder!.label}. Nothing is deleted, and you can undo it while Atlantis stays open.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Move files', onPress: () => run('Moving files', async () => {
      const { moved, failed } = await applyMoves(folder!.dir, plan!);
      setPlan(null); await reload(folder!.dir);
      setNote(`${moved} files moved.${failed.length ? ` ${failed.length} could not be moved: ${failed.slice(0, 5).join(', ')}.` : ''}`);
    }) },
  ]);

  const undo = () => run('Putting files back', async () => {
    const n = await undoLastMoves();
    await reload(folder!.dir);
    setNote(`${n} files put back.`);
  });

  return (
    <SafeAreaView style={styles.fill} edges={embedded ? [] : ['top']}>
      {!embedded && <ScreenHeader title="Folder helper" />}
      <ScrollView contentContainerStyle={styles.body} testID="folder-helper">
        <Text style={styles.hint}>Pick a folder to ask questions about its documents with any model, or to tidy it into folders. Nothing is moved until you say so, and nothing is deleted.</Text>
        <Button title={folder ? 'Choose another folder' : 'Choose a folder'} onPress={choose} disabled={!!busy} testID="folder-choose" />
        {busy ? <View style={styles.row}><ActivityIndicator /><Text style={styles.hint}>{busy}</Text></View> : null}
        {note ? <Text style={styles.note} testID="folder-note">{note}</Text> : null}
        {folder ? (
          <View style={styles.card} testID="folder-summary">
            <Text style={styles.title}>{folder.label}</Text>
            {folderSummary(entries).map((l) => <Text key={l} style={styles.meta}>{l}</Text>)}
            <Button title="Ask about these files" onPress={ask} disabled={!!busy} testID="folder-ask" />
            <Button title="Suggest a tidy-up by kind" variant="secondary" onPress={() => setPlan(planTidy(entries))} disabled={!!busy} testID="folder-plan" />
            <Button title="Group documents by topic with AI" variant="secondary" onPress={topics} disabled={!!busy} testID="folder-topics" />
            {canUndo() ? <Button title="Undo the last tidy-up" variant="ghost" onPress={undo} disabled={!!busy} testID="folder-undo" /> : null}
          </View>
        ) : null}
        {plan ? (
          <View style={styles.card} testID="folder-plan-list">
            <Text style={styles.title}>{plan.length ? `${plan.length} files to move` : 'This folder is already tidy at the top level.'}</Text>
            {plan.slice(0, SHOWN).map((m) => <Text key={m.from} style={styles.meta}>{m.from} {'->'} {m.to.split('/')[0]} ({m.reason})</Text>)}
            {plan.length > SHOWN ? <Text style={styles.meta}>and {plan.length - SHOWN} more</Text> : null}
            {plan.length ? <Button title="Move files" onPress={move} disabled={!!busy} testID="folder-move" /> : null}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) => ({
  fill: { flex: 1, backgroundColor: colors.background },
  body: { padding: SPACING.lg, gap: SPACING.sm },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm },
  hint: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary },
  note: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  card: { padding: SPACING.md, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: SPACING.xs },
  title: { ...TYPOGRAPHY.body, color: colors.text },
  meta: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
});
