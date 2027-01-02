import React, { useState, useSyncExternalStore } from 'react';
import { ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLayoutClass } from '../hooks/useLayoutClass';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useNavigation } from '@react-navigation/native';
import { ScreenHeader } from '../components/ScreenHeader';
import { EmptyState } from '../components/EmptyState';
import { agentActivity, ActivityEntry, ActivityStatus, formatActivity } from '../services/agentActivity';
import { runSavedSuite } from '../services/sandbox/sandboxTools';
import { useTestSuites } from '../services/sandbox/testSuites';
import { changeTexts, undoChange, undoRun, useUndoLog } from '../services/undo/undoLog';
import { changesText } from '../coding/lineDiff';

/** The name the person sees for each tool. */
const LABEL: Record<string, string> = {
  browse_open: 'Opened a page',
  browse_read: 'Read a page',
  browse_click: 'Pressed a button',
  browse_click_text: 'Pressed a link or button by its words',
  browse_type: 'Typed into a field',
  browse_fill: 'Filled a field by its label',
  browse_wait: 'Waited for the page',
  browse_scroll: 'Scrolled a page',
  browse_back: 'Went back a page',
  browse_key: 'Pressed a key on a page',
  move_file: 'Moved a file or folder',
  copy_file: 'Copied a file or folder',
  create_folder: 'Made a folder',
  run_code: 'Ran code',
  check_page: 'Checked a page',
  scheduled_read: 'Read a page for a schedule',
  github_repos: 'Listed GitHub repos',
  github_list: 'Listed a GitHub folder',
  github_read: 'Read a GitHub file',
  github_write: 'Changed a GitHub file',
  github_prs: 'Listed pull requests',
  github_open_pr: 'Opened a pull request',
  github_merge_pr: 'Merged a pull request',
  github_workflows: 'Listed workflows',
  github_run_workflow: 'Started a workflow',
  github_runs: 'Checked workflow runs',
  github_account_repos: 'Listed your GitHub repos',
  github_create_repo: 'Created a private repo',
  github_status: 'Checked repo status',
};

const STATUS_TEXT: Record<ActivityStatus, string> = { done: 'Done', declined: 'You said no', failed: 'Failed' };

export const AgentActivityScreen: React.FC = () => {
  const { twoPane } = useLayoutClass();
  const { colors } = useTheme();
  const navigation = useNavigation() as unknown as { navigate: (route: string, params?: object) => void };
  const entries = useSyncExternalStore(agentActivity.subscribe, agentActivity.snapshot);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']} testID="agent-activity-screen">
      <ScreenHeader
        title="Agent activity"
        right={entries.length > 0 ? (
          <View style={styles.actions}>
            <TouchableOpacity style={styles.tap} onPress={() => { void Share.share({ title: 'Atlantis agent activity', message: formatActivity(entries) }).catch(() => undefined); }} accessibilityRole="button" accessibilityLabel="Export activity" testID="activity-export">
              <Text style={[styles.action, { color: colors.primary }]}>Export</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.tap} onPress={() => agentActivity.clear()} accessibilityRole="button" accessibilityLabel="Clear activity" testID="activity-clear">
              <Text style={[styles.action, { color: colors.primary }]}>Clear</Text>
            </TouchableOpacity>
          </View>
        ) : undefined}
      />
      <Text style={[styles.description, { color: colors.textSecondary }]}>
        Every step the agent takes in the browser and the code playground, newest first. Text you type into a page is not shown.
      </Text>
      <ScrollView contentContainerStyle={styles.list}>
        {twoPane ? (
          <View style={styles.twoPane} testID="activity-two-pane">
            <View style={styles.paneHalf}><SuitesSection /></View>
            <View style={styles.paneHalf}><ChangesSection /></View>
          </View>
        ) : (
          <>
            <SuitesSection />
            <ChangesSection />
          </>
        )}
        {entries.length === 0 && (
          <EmptyState icon="activity" title="Nothing yet" body="When the agent opens a page or runs code, it shows here."
            action={{ label: 'Open Chats', onPress: () => navigation.navigate('Main', { screen: 'ChatsTab' }) }} testID="activity-empty" />
        )}
        {entries.map((e) => <ActivityRow key={e.id} entry={e} />)}
      </ScrollView>
    </SafeAreaView>
  );
};

/** The files the agent changed, newest first. Undo puts back the text the file had before that change. */
const ChangesSection: React.FC = () => {
  const { colors } = useTheme();
  const entries = useUndoLog((st) => st.entries);
  const [notes, setNotes] = useState<Record<string, string>>({});
  // The lines a change added and removed, shown under it on a tap. The file as it is now counts, so later edits show too.
  const [shown, setShown] = useState<Record<string, string>>({});
  if (entries.length === 0) return null;
  const undo = (id: string) => {
    undoChange(id)
      .then((text) => setNotes((n) => ({ ...n, [id]: text })))
      .catch((e: Error) => setNotes((n) => ({ ...n, [id]: e.message })));
  };
  // A coding run's changes are taken back together. The note for the run is kept under its id.
  const undoWholeRun = (run: string) => {
    undoRun(run)
      .then((lines) => setNotes((n) => ({ ...n, [run]: lines.join('\n') || 'Nothing to undo.' })))
      .catch((e: Error) => setNotes((n) => ({ ...n, [run]: e.message })));
  };
  const toggleChanges = (id: string) => {
    if (shown[id] !== undefined) { setShown((s) => { const next = { ...s }; delete next[id]; return next; }); return; }
    changeTexts(id)
      .then(({ path, before, after }) => setShown((s) => ({ ...s, [id]: after === null ? 'The file is gone now.' : changesText([{ path, before, after }], 200) || 'No lines differ now.' })))
      .catch((e: Error) => setShown((s) => ({ ...s, [id]: e.message })));
  };
  const runs = [...new Set(entries.map((e) => e.run).filter((r): r is string => !!r))];
  return (
    <View style={[styles.row, { borderColor: colors.border }]} testID="activity-changes">
      <Text style={[styles.title, { color: colors.text }]}>Files Atlantis changed</Text>
      {runs.map((run) => (
        <View key={run} style={styles.suite} testID={`run-${run}`}>
          <View style={styles.rowTop}>
            <Text style={[styles.description, { color: colors.text }]}>{`Coding run: ${entries.filter((e) => e.run === run).length} file(s)`}</Text>
            <TouchableOpacity style={styles.tap} onPress={() => undoWholeRun(run)} accessibilityRole="button" accessibilityLabel="Undo this coding run" testID={`undo-run-${run}`}>
              <Text style={[styles.action, { color: colors.primary }]}>Undo this run</Text>
            </TouchableOpacity>
          </View>
          {notes[run] ? <Text style={[styles.meta, { color: colors.textSecondary }]}>{notes[run]}</Text> : null}
        </View>
      ))}
      {entries.map((e) => (
        <View key={e.id} style={styles.suite} testID={`change-${e.id}`}>
          <View style={styles.rowTop}>
            <Text style={[styles.description, { color: colors.text }]} numberOfLines={2}>{`${e.note}: ${e.path}`}</Text>
            <View style={styles.actions}>
              <TouchableOpacity style={styles.tap} onPress={() => toggleChanges(e.id)} accessibilityRole="button" accessibilityLabel={`Show the lines changed in ${e.path}`} testID={`changes-${e.id}`}>
                <Text style={[styles.action, { color: colors.primary }]}>{shown[e.id] !== undefined ? 'Hide changes' : 'Show changes'}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.tap} onPress={() => undo(e.id)} accessibilityRole="button" accessibilityLabel={`Undo change to ${e.path}`} testID={`undo-${e.id}`}>
                <Text style={[styles.action, { color: colors.primary }]}>Undo</Text>
              </TouchableOpacity>
            </View>
          </View>
          {shown[e.id] !== undefined ? <Text style={[styles.diff, { color: colors.text }]} selectable testID={`diff-${e.id}`}>{shown[e.id]}</Text> : null}
          {notes[e.id] ? <Text style={[styles.meta, { color: colors.textSecondary }]}>{notes[e.id]}</Text> : null}
        </View>
      ))}
    </View>
  );
};

/** The test suites the agent saved. Run goes through the playground, so it is logged like any other run. */
const SuitesSection: React.FC = () => {
  const { colors } = useTheme();
  // Select the stored object, not a fresh array: a new array on every read would re-render forever.
  const names = Object.keys(useTestSuites((st) => st.suites));
  const [results, setResults] = useState<Record<string, string>>({});
  if (names.length === 0) return null;
  const run = (name: string) => {
    runSavedSuite(name)
      .then((text) => setResults((r) => ({ ...r, [name]: text })))
      .catch((e: Error) => setResults((r) => ({ ...r, [name]: e.message })));
  };
  return (
    <View style={[styles.row, { borderColor: colors.border }]} testID="activity-suites">
      <Text style={[styles.title, { color: colors.text }]}>Saved test suites</Text>
      {names.map((name) => (
        <View key={name} style={styles.suite} testID={`suite-${name}`}>
          <View style={styles.rowTop}>
            <Text style={[styles.description, { color: colors.text }]}>{name}</Text>
            <View style={styles.actions}>
              <TouchableOpacity style={styles.tap} onPress={() => run(name)} accessibilityRole="button" accessibilityLabel={`Run suite ${name}`} testID={`suite-run-${name}`}>
                <Text style={[styles.action, { color: colors.primary }]}>Run</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.tap} onPress={() => useTestSuites.getState().remove(name)} accessibilityRole="button" accessibilityLabel={`Delete suite ${name}`} testID={`suite-delete-${name}`}>
                <Text style={[styles.action, { color: colors.primary }]}>Delete</Text>
              </TouchableOpacity>
            </View>
          </View>
          {results[name] ? <Text style={[styles.meta, { color: colors.textSecondary }]} testID={`suite-result-${name}`}>{results[name]}</Text> : null}
        </View>
      ))}
    </View>
  );
};

const ActivityRow: React.FC<{ entry: ActivityEntry }> = ({ entry }) => {
  const { colors } = useTheme();
  const statusColor = entry.status === 'failed' ? colors.error : colors.textSecondary;
  return (
    <View style={[styles.row, { borderColor: colors.border }]} testID={`activity-row-${entry.id}`}>
      <View style={styles.rowTop}>
        <Text style={[styles.title, { color: colors.text }]}>{LABEL[entry.tool] ?? entry.tool}</Text>
        <Text style={[styles.meta, { color: statusColor }]} testID={`activity-status-${entry.id}`}>{STATUS_TEXT[entry.status]}</Text>
      </View>
      {entry.summary ? <Text style={[styles.description, { color: colors.text }]}>{entry.summary}</Text> : null}
      <Text style={[styles.meta, { color: colors.textSecondary }]} numberOfLines={3}>{entry.detail}</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>{new Date(entry.at).toLocaleTimeString()}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  description: { ...TYPOGRAPHY.bodySmall, paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm },
  list: { padding: SPACING.lg, gap: SPACING.sm, width: '100%' as const, maxWidth: 920, alignSelf: 'center' as const },
  row: { borderWidth: 1, padding: SPACING.md, gap: SPACING.xs },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { ...TYPOGRAPHY.h3 },
  meta: { ...TYPOGRAPHY.meta },
  actions: { flexDirection: 'row', gap: SPACING.lg },
  suite: { gap: SPACING.xs, paddingTop: SPACING.xs },
  action: { ...TYPOGRAPHY.bodySmall },
  diff: { ...TYPOGRAPHY.meta, fontFamily: 'monospace' },
  tap: { minWidth: 48, minHeight: 48, alignItems: 'center' as const, justifyContent: 'center' as const },
  twoPane: { flexDirection: 'row' as const, gap: SPACING.lg },
  paneHalf: { flex: 1 },
});

