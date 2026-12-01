import React from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NavigationRouteContext, useNavigation } from '@react-navigation/native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { Button } from '../components/Button';
import { useWideLayout } from '../hooks/useWideLayout';
import { timeLeft, useLongActivity, type RunActivity } from './activity';
import { unitMessage } from './format';
import { AskBox, SteerPanel } from './LongRunParts';
import { cancelLongRun, exportLongRun, pauseLongRun, redoDocuments, removeLongRun, resumeLongRun, retryFailedLongRun, reviewLongRun } from './service';
import { useLongRuns } from './store';
import type { LongJob, LongUnit } from './types';

const UP_NEXT = 5;
const LOG_SHOWN = 8;

const clock = (at: number): string => new Date(at).toTimeString().slice(0, 8);

/** One word for how a finished document stands. */
function chip(job: LongJob, u: LongUnit): string {
  const r = job.results[u.id];
  if (r.error) return 'Failed';
  if (r.review) return r.review.ok ? 'Checked' : 'Needs attention';
  return r.unverified?.length || r.droppedQuotes ? 'Check figures' : 'Done';
}

/** The task, a progress bar, the counts and the time left. */
const StatusCard: React.FC<{ job: LongJob; finished: LongUnit[]; pending: LongUnit[] }> = ({ job, finished, pending }) => {
  const { colors } = useTheme();
  const failed = finished.filter((u) => job.results[u.id].error).length;
  const times = finished.filter((u) => !job.results[u.id].error).map((u) => job.results[u.id].ms).filter((m): m is number => typeof m === 'number');
  const live = job.status === 'running';
  const percent = job.units.length ? Math.round((finished.length / job.units.length) * 100) : 0;
  const word = live ? (job.note ? 'Working' : 'Running') : job.status === 'paused' ? 'Paused' : job.status === 'done' ? 'Finished' : 'Cancelled';
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="longrun-run-status">
      <Text style={{ color: colors.text, ...TYPOGRAPHY.body }} numberOfLines={3}>{job.instruction}</Text>
      {!!job.folder && <Text style={{ color: colors.textMuted, ...TYPOGRAPHY.bodySmall }} numberOfLines={1}>{job.folder}</Text>}
      <View style={[styles.track, { backgroundColor: colors.border }]}><View style={[styles.fillBar, { width: `${percent}%`, backgroundColor: colors.primary }]} testID="longrun-bar" /></View>
      <Text style={{ color: colors.textSecondary, ...TYPOGRAPHY.bodySmall }} testID="longrun-run-count">{`${word}: ${finished.length} of ${job.units.length} documents${failed ? `, ${failed} failed` : ''}`}</Text>
      {live && !!pending.length && <Text style={{ color: colors.textMuted, ...TYPOGRAPHY.bodySmall }} testID="longrun-eta">{timeLeft(times, pending.length)}</Text>}
      {!!job.note && <Text style={{ color: colors.textMuted, ...TYPOGRAPHY.bodySmall }}>{job.note}</Text>}
    </View>
  );
};

/** What the AI is doing this moment, the document it is on, and a peek at what it last wrote. */
const NowCard: React.FC<{ job: LongJob; current?: LongUnit; activity?: RunActivity }> = ({ job, current, activity }) => {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="longrun-now">
      <View style={styles.row}>
        <ActivityIndicator color={colors.primary} />
        <Text style={[styles.flex, { color: colors.text, ...TYPOGRAPHY.body }]} testID="longrun-now-text">{activity?.now || 'Starting...'}</Text>
      </View>
      {!!current && <Text style={{ color: colors.textSecondary, ...TYPOGRAPHY.bodySmall }}>{`Document ${job.units.indexOf(current) + 1} of ${job.units.length}: ${current.name}`}</Text>}
      {!!activity?.stopping && <Text style={{ color: colors.primary, ...TYPOGRAPHY.bodySmall }} testID="longrun-stopping">{activity.stopping}</Text>}
      {!!activity?.lastReply && <Text style={{ color: colors.textMuted, ...TYPOGRAPHY.bodySmall }} numberOfLines={5} testID="longrun-latest">{`Latest from the AI: ${activity.lastReply}`}</Text>}
    </View>
  );
};

/** A finished run: where the report is, share, retry, and a box to ask the results a question. */
const DoneCard: React.FC<{ job: LongJob; failed: number; onError: (m: string) => void; onRemoved: () => void }> = ({ job, failed, onError, onRemoved }) => {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="longrun-done">
      <Text style={{ color: colors.text, ...TYPOGRAPHY.h3 }}>Finished</Text>
      {!!job.reportPath && <Text style={{ color: colors.text, ...TYPOGRAPHY.bodySmall }} numberOfLines={3} testID="longrun-report-path">{`Report saved: ${job.reportPath}`}</Text>}
      <View style={styles.row}>
        <Button title={job.reportPath ? 'Share report' : 'Save as Word'} size="small" variant="outline" onPress={() => { exportLongRun(job.id).catch((e) => onError(`Could not save the report: ${String(e?.message || e)}`)); }} testID="longrun-export" />
        {failed > 0 && <Button title="Retry failed" size="small" variant="outline" onPress={() => retryFailedLongRun(job.id)} testID="longrun-retry" />}
        <Button title="Remove" size="small" variant="ghost" onPress={() => { removeLongRun(job.id); onRemoved(); }} testID="longrun-remove" />
      </View>
      <AskBox job={job} onError={onError} />
    </View>
  );
};

/** One finished document: its name and standing; opened, its summary, do it again, and check it against the document. */
const UnitRow: React.FC<{ job: LongJob; unit: LongUnit; expanded: boolean; onToggle: () => void }> = ({ job, unit, expanded, onToggle }) => {
  const { colors } = useTheme();
  const r = job.results[unit.id];
  const busy = job.status === 'running';
  const bad = !!r.error || r.review?.ok === false;
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} testID={`longrun-unit-${unit.id}`}>
      <TouchableOpacity onPress={onToggle} accessibilityRole="button" accessibilityLabel={`${unit.name}, ${chip(job, unit)}`} style={styles.row}>
        <Text style={[styles.flex, { color: colors.text, ...TYPOGRAPHY.bodySmall }]} numberOfLines={expanded ? 3 : 1}>{unit.name}</Text>
        <Text style={{ color: bad ? colors.error : colors.textMuted, ...TYPOGRAPHY.meta }} testID={`longrun-chip-${unit.id}`}>{chip(job, unit)}</Text>
      </TouchableOpacity>
      {expanded && (
        <View style={styles.gap}>
          <Text selectable style={{ color: colors.textSecondary, ...TYPOGRAPHY.bodySmall }} testID="longrun-unit-text">{unitMessage(job, unit.id).split('\n').slice(1).join('\n')}</Text>
          <View style={styles.row}>
            <Button title="Do again" size="small" variant="outline" disabled={busy} onPress={() => redoDocuments(job.id, [unit.id])} testID={`longrun-redo-${unit.id}`} />
            {!r.error && <Button title="Check against the document" size="small" variant="outline" disabled={busy} onPress={() => reviewLongRun(job.id, [unit.id])} testID={`longrun-review-${unit.id}`} />}
          </View>
        </View>
      )}
    </View>
  );
};

/** The next few documents, and what is written after the last one. */
const UpNext: React.FC<{ pending: LongUnit[]; live: boolean }> = ({ pending, live }) => {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="longrun-upnext">
      <Text style={{ color: colors.text, ...TYPOGRAPHY.h3 }}>{`Left to do (${pending.length})`}</Text>
      {pending.slice(0, UP_NEXT).map((u) => <Text key={u.id} style={{ color: colors.textSecondary, ...TYPOGRAPHY.bodySmall }} numberOfLines={1}>{u.name}</Text>)}
      {pending.length > UP_NEXT && <Text style={{ color: colors.textMuted, ...TYPOGRAPHY.bodySmall }}>{`and ${pending.length - UP_NEXT} more`}</Text>}
      {live && <Text style={{ color: colors.textMuted, ...TYPOGRAPHY.bodySmall }}>Then an overview, a list of conflicts and a glossary.</Text>}
    </View>
  );
};

/** The changes of course so far, and a fold-out of the last things the AI did. */
const Trail: React.FC<{ job: LongJob; activity?: RunActivity }> = ({ job, activity }) => {
  const { colors } = useTheme();
  const [log, setLog] = React.useState(false);
  return (
    <View style={styles.gap}>
      {!!job.history?.length && (
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="longrun-history">
          <Text style={{ color: colors.text, ...TYPOGRAPHY.h3 }}>Changes of course</Text>
          {job.history.map((h) => <Text key={h.at} style={{ color: colors.textSecondary, ...TYPOGRAPHY.bodySmall }}>{`${clock(h.at)}  ${h.text}`}</Text>)}
        </View>
      )}
      {!!activity?.log.length && (
        <>
          <TouchableOpacity onPress={() => setLog(!log)} accessibilityRole="button" accessibilityLabel="Show what it has been doing" testID="longrun-log-toggle">
            <Text style={{ color: colors.primary, ...TYPOGRAPHY.bodySmall }}>{log ? 'Hide activity' : 'Show what it has been doing'}</Text>
          </TouchableOpacity>
          {log && activity.log.slice(-LOG_SHOWN).map((l) => <Text key={`${l.at}-${l.text}`} style={{ color: colors.textMuted, ...TYPOGRAPHY.bodySmall }}>{`${clock(l.at)}  ${l.text}`}</Text>)}
        </>
      )}
    </View>
  );
};

/**
 * Watch a long run: what the AI is doing right now and what it last wrote, what is left, what is finished (each with its summary, a redo and
 * a check against the document), and the controls to pause, change course or have it check its own work. Shows `useLongRuns` and
 * `useLongActivity`; the work is in ./service.
 */
export const LongRunRunScreen: React.FC = () => {
  const { colors } = useTheme();
  const wide = useWideLayout(760);
  const navigation = useNavigation<any>();
  const jobId = (React.useContext(NavigationRouteContext)?.params as { jobId?: string } | undefined)?.jobId ?? '';
  const job = useLongRuns((s) => s.jobs.find((j) => j.id === jobId));
  const activity = useLongActivity((s) => s.byJob[jobId]);
  const [open, setOpen] = React.useState<string | null>(null);
  const [steer, setSteer] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  if (!job) {
    return (
      <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
        <ScreenHeader title="Long run" />
        <Text style={[styles.body, { color: colors.textSecondary, ...TYPOGRAPHY.body }]}>This run is not available any more.</Text>
      </SafeAreaView>
    );
  }
  const finished = job.units.filter((u) => job.results[u.id]);
  const pending = job.units.filter((u) => !job.results[u.id]);
  const live = job.status === 'running';

  const header = (
    <View style={styles.gap}>
      <StatusCard job={job} finished={finished} pending={pending} />
      {live && <NowCard job={job} current={pending[0]} activity={activity} />}
      <View style={styles.row}>
        {live && <Button title="Pause" size="small" variant="outline" onPress={() => pauseLongRun(job.id)} testID="longrun-pause" />}
        {job.status === 'paused' && <Button title="Resume" size="small" onPress={() => resumeLongRun(job.id)} testID="longrun-resume" />}
        {(live || job.status === 'paused') && <Button title="Cancel" size="small" variant="danger" onPress={() => cancelLongRun(job.id)} testID="longrun-cancel" />}
        <Button title="Open chat" size="small" variant="outline" onPress={() => navigation.navigate('Chat', { conversationId: job.conversationId })} testID="longrun-open" />
        {job.status !== 'cancelled' && <Button title={steer ? 'Hide course controls' : 'Change course or check its work'} size="small" variant="outline" onPress={() => setSteer(!steer)} testID="longrun-steer-toggle" />}
      </View>
      {steer && job.status !== 'cancelled' && <SteerPanel job={job} />}
      {!!error && <Text style={{ color: colors.error, ...TYPOGRAPHY.bodySmall }} testID="longrun-error">{error}</Text>}
      {!!pending.length && <UpNext pending={pending} live={live} />}
      {job.status === 'done' && !pending.length && <DoneCard job={job} failed={finished.filter((u) => job.results[u.id].error).length} onError={setError} onRemoved={() => navigation.goBack()} />}
      <Trail job={job} activity={activity} />
      {!!finished.length && <Text style={{ color: colors.text, ...TYPOGRAPHY.h3 }}>{`Finished (${finished.length})`}</Text>}
    </View>
  );

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Long run" />
      <KeyboardAvoidingView style={styles.fill} behavior="padding">
        <FlatList
          data={[...finished].reverse()}
          keyExtractor={(u) => u.id}
          renderItem={({ item }) => <UnitRow job={job} unit={item} expanded={open === item.id} onToggle={() => setOpen(open === item.id ? null : item.id)} />}
          ListHeaderComponent={header}
          contentContainerStyle={[styles.body, wide.column]}
          ItemSeparatorComponent={Gap}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const Gap = () => <View style={{ height: SPACING.sm }} />;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1 },
  body: { padding: SPACING.lg, paddingBottom: SPACING.xl * 3, gap: SPACING.md },
  gap: { gap: SPACING.sm },
  card: { borderWidth: 1, borderRadius: SPACING.md, padding: SPACING.md, gap: SPACING.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: SPACING.sm },
  track: { height: SPACING.sm, borderRadius: SPACING.xs, overflow: 'hidden' },
  fillBar: { height: SPACING.sm },
});
