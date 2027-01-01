import React, { useState } from 'react';
import { Alert, View, Text, TextInput, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { TYPOGRAPHY, SPACING } from '../constants';
import { SIZES } from '../design/tokens';
import { useTeamStore, type TeamRunRecord } from '../teams/store';
import { isTeamRunRunning, resumeTeamInProject, runTeamInProject, stopTeamRun } from '../teams/runner';
import type { Team, TeamDeliverable, TeamPhase, WorkstreamSummary } from '../teams/types';
import { ErrorState } from '../components/ErrorState';
import { phaseFromTeamPhase, phaseReport } from '../workcenter/progress';
import { previewTeamArtifactDiff, rollbackTeamArtifacts } from '../teams/artifactFiles';

const KIND_LABEL: Record<string, string> = { draft: 'Draft', checks: 'Checks', review: 'Review', reply: 'Reply', revision: 'Revised draft', workstream: 'Workstream' };
const PHASE_LABEL: Record<TeamPhase, string> = {
  idle: 'Idle', thinking: 'Thinking', running: 'Running', awaiting_permission: 'Waiting for your permission',
  paused: 'Paused', failed: 'Failed', done: 'Done',
};
const DELIVERABLE_LABEL: Record<string, string> = {
  verified: 'Verified', reviewed: 'Reviewed', unverified: 'Unverified', draft: 'Draft', partial: 'Partial', blocked: 'Blocked',
};
const VERIFIED_BY: Record<string, string> = { checks: 'by checks', reviewer: 'by the reviewer', none: 'not verified' };

const timeText = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleTimeString();
};

function verdictFor(run: TeamRunRecord, interrupted: boolean, leader: boolean): string {
  if (interrupted) return 'The app closed before this run finished. Resume continues from the last saved step.';
  if (run.status === 'error') return `The run stopped: ${run.error ?? 'unknown error'}`;
  if (!leader) return `${run.openFindings.length} open point${run.openFindings.length === 1 ? '' : 's'} for the person to review.`;
  const rounds = `${run.rounds} round${run.rounds === 1 ? '' : 's'}`;
  return run.openFindings.length ? `${run.openFindings.length} open after ${rounds}. Open points are listed below.` : `Clean: no open findings after ${rounds}.`;
}

type PanelStyles = ReturnType<typeof createStyles>;

interface HeaderProps {
  team: Team; run: TeamRunRecord; styles: PanelStyles; leader: boolean; busy: boolean;
  interrupted: boolean; paused: boolean; running: boolean;
  onStop: () => void; onResume: () => void; onRetry: () => void;
}

function teamProgressText(input: { run: TeamRunRecord; phase: TeamPhase | undefined; running: boolean; paused: boolean; interrupted: boolean }): string {
  const { run, phase, running, paused, interrupted } = input;
  const lastAt = Date.parse(run.checkpoints?.[run.checkpoints.length - 1]?.at ?? run.at);
  const report = phaseReport({
    phase: interrupted ? 'waiting' : phaseFromTeamPhase(phase ?? 'idle'),
    running: running && !paused && !interrupted,
    updatedAt: Number.isFinite(lastAt) ? lastAt : Date.now(),
    activity: run.checkpoint?.activeTool ? `Using ${run.checkpoint.activeTool}` : undefined,
    done: phase === 'done',
  });
  const stall = report.stalled && report.stallNote ? ` · ${report.stallNote}` : '';
  return `Progress: ${report.phaseLabel} · last change ${report.sinceLabel}${stall}`;
}

function RunHeader({ team, run, styles, leader, busy, interrupted, paused, running, onStop, onResume, onRetry }: HeaderProps) {
  const phase: TeamPhase | undefined = interrupted ? 'paused' : run.phase;
  const receipts = run.receipts?.length ?? 0;
  const stateText = `${phase ? PHASE_LABEL[phase] : 'Idle'}${paused ? ' (paused)' : ''}${interrupted ? ' (interrupted)' : ''}`;
  const progressText = teamProgressText({ run, phase, running, paused, interrupted });
  return (
    <View>
      <Text style={styles.verdict}>{verdictFor(run, interrupted, leader)}</Text>
      <Text testID="team-phase" style={styles.meta}>State: {stateText}</Text>
      <Text testID="team-progress" style={styles.meta}>{progressText}</Text>
      <Text testID="team-budget" style={styles.meta}>Budget: {run.rounds} of {team.roundLimit} round{team.roundLimit === 1 ? '' : 's'} used. {receipts} tool receipt{receipts === 1 ? '' : 's'} saved.</Text>
      {!!run.modelId && <Text style={styles.meta}>Model: {run.modelId}</Text>}
      {!!run.checkpoint?.activeTool && <Text style={styles.meta}>Now using: {run.checkpoint.activeTool}</Text>}
      <Text style={styles.meta}>{run.conversationId ? 'Saved to a chat in the project.' : 'Not saved to a chat. The project may be locked, or a chat could not be created. Unlock it if needed and run again.'}</Text>
      <View style={styles.row}>
        {running && <PanelButton testID="team-stop" label="Stop" styles={styles} onPress={onStop} />}
        {!running && (interrupted || paused) && <PanelButton testID="team-resume" label={busy ? 'Resuming...' : 'Resume'} styles={styles} onPress={onResume} disabled={busy} />}
        {!running && !interrupted && !paused && <PanelButton testID="team-retry" label={busy ? 'Starting...' : 'Run again'} styles={styles} onPress={onRetry} disabled={busy} />}
      </View>
    </View>
  );
}

function PanelButton({ testID, label, styles, onPress, disabled }: { testID: string; label: string; styles: PanelStyles; onPress: () => void; disabled?: boolean }) {
  return (
    <TouchableOpacity testID={testID} onPress={onPress} disabled={disabled} style={styles.actionBtn}
      accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }}>
      <Text style={styles.actionText}>{label}</Text>
    </TouchableOpacity>
  );
}

function CheckpointsCard({ marks, styles }: { marks: { at: string; label: string }[]; styles: PanelStyles }) {
  if (marks.length === 0) return null;
  return (
    <View testID="team-checkpoints" style={styles.card}>
      <Text style={styles.cardTitle}>Checkpoints</Text>
      {marks.slice(-5).map((m, i) => <Text key={`${m.at}-${i}`} style={styles.meta}>{timeText(m.at)} · {m.label}</Text>)}
    </View>
  );
}

function DeliverableCard({ deliverable, styles }: { deliverable: TeamDeliverable; styles: PanelStyles }) {
  const [diff, setDiff] = useState<Awaited<ReturnType<typeof previewTeamArtifactDiff>> | null>(null);
  const [fileNote, setFileNote] = useState<string | null>(null);
  const [fileBusy, setFileBusy] = useState(false);
  const exportRecord = deliverable.artifactExport;
  const showDiff = async () => {
    if (!exportRecord) return;
    setFileBusy(true);
    setFileNote(null);
    try { setDiff(await previewTeamArtifactDiff(deliverable.artifacts, exportRecord)); } catch (e) {
      setFileNote(e instanceof Error ? e.message : 'The files could not be compared.');
    } finally { setFileBusy(false); }
  };
  const rollbackNow = async () => {
    if (!exportRecord || fileBusy) return;
    setFileBusy(true);
    setFileNote(null);
    try {
      const done = await rollbackTeamArtifacts(exportRecord);
      setFileNote(`Rolled back ${done.restored} replaced file(s) and removed ${done.removed} new file(s).`);
    } catch (e) {
      setFileNote(e instanceof Error ? e.message : 'The files could not be rolled back.');
    } finally { setFileBusy(false); }
  };
  const confirmRollback = () => {
    if (!exportRecord || fileBusy) return;
    Alert.alert(
      'Roll back team files?',
      'This restores files this run replaced and removes files it added.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Roll back', style: 'destructive', onPress: () => { void rollbackNow(); } },
      ],
    );
  };
  return (
    <View testID="team-deliverable" style={styles.card}>
      <Text style={styles.cardTitle}>{deliverable.title}</Text>
      <Text testID="team-deliverable-status" style={styles.meta}>
        {DELIVERABLE_LABEL[deliverable.status] ?? deliverable.status} · revision {deliverable.revision} · {VERIFIED_BY[deliverable.verifiedBy] ?? deliverable.verifiedBy} · {deliverable.kind}
      </Text>
      {deliverable.tests.map((t, i) => (
        <Text key={`${t.name}-${i}`} style={styles.body}>{t.passed ? 'Passed' : 'Failed'}: {t.name}{t.detail ? ` - ${t.detail}` : ''}</Text>
      ))}
      {deliverable.tests.length === 0 && <Text style={styles.meta}>No checks ran on this deliverable.</Text>}
      {deliverable.openFindings.length > 0 && <Text style={styles.body}>Still open: {deliverable.openFindings.join('; ')}</Text>}
      {deliverable.artifacts.map((artifact) => (
        <Text key={artifact.path} testID={`team-artifact-${artifact.path}`} style={styles.meta}>
          {artifact.path} · {artifact.fileHandle ? `saved at ${artifact.fileHandle.absolutePath} · ${artifact.fileHandle.checksum}` : 'not saved to a file yet'}
        </Text>
      ))}
      {exportRecord && (
        <>
          <Text style={styles.meta}>
            Export: {exportRecord.rolledBackAt ? `rolled back at ${exportRecord.rolledBackAt}` : exportRecord.exportRoot}
          </Text>
          <View style={styles.row}>
            <PanelButton testID="team-artifact-diff" label={fileBusy ? 'Working...' : 'Show file diff'} styles={styles} onPress={showDiff} disabled={fileBusy} />
            {!exportRecord.rolledBackAt && <PanelButton testID="team-artifact-rollback" label="Rollback files" styles={styles} onPress={confirmRollback} disabled={fileBusy} />}
          </View>
          {fileNote && <Text style={styles.meta}>{fileNote}</Text>}
          {diff?.map((item) => (
            <Text key={item.path} style={styles.meta}>{item.path}: {item.status}, +{item.linesAdded} -{item.linesRemoved}</Text>
          ))}
        </>
      )}
      <Text style={styles.deliverableText}>{deliverable.content}</Text>
    </View>
  );
}

function WorkstreamsList({ workstreams, styles }: { workstreams: WorkstreamSummary[]; styles: PanelStyles }) {
  return (
    <View testID="team-workstreams">
      <Text style={styles.section}>Workstreams</Text>
      {workstreams.map((w) => (
        <View key={w.id} style={styles.card}>
          <Text style={styles.cardTitle}>{w.title} · {w.memberName}</Text>
          <Text style={styles.meta}>{w.status}{w.files.length ? ` · files: ${w.files.join(', ')}` : ''}{w.dependsOn.length ? ` · after ${w.dependsOn.join(', ')}` : ''}</Text>
          {!!w.report && <Text style={styles.body}>{w.report}</Text>}
          {!!w.error && <Text style={styles.body}>{w.error}</Text>}
        </View>
      ))}
    </View>
  );
}

function FindingsAndTranscript({ run, styles }: { run: TeamRunRecord; styles: PanelStyles }) {
  return (
    <View>
      {run.openFindings.map((f) => (
        <View key={f.id} testID={`open-finding-${f.id}`} style={styles.card}>
          <Text style={styles.passage}>"{f.passage}"</Text>
          <Text style={styles.body}>{f.issue}</Text>
          <Text style={styles.meta}>{f.source === 'check' ? 'From a check' : 'From a reviewer'}</Text>
        </View>
      ))}
      <Text style={styles.section}>Transcript</Text>
      {run.transcript.map((e) => (
        <View key={e.id} testID={`transcript-${e.id}`} style={styles.card}>
          <Text style={styles.meta}>{e.speakerName} · {KIND_LABEL[e.kind] ?? e.kind} · round {e.round}</Text>
          <Text style={styles.body}>{e.text}</Text>
        </View>
      ))}
    </View>
  );
}

/** What to tell the person when the team is too small to run, or null when it can. */
function missingMembers(team: Team): string | null {
  if (team.mode === 'parallel') return team.members.length < 2 ? 'Add at least two members above before running the team.' : null;
  return team.members.length ? null : 'Add a member above before running the team.';
}

/** Run a team on a task. Shows the deliverable, budget, checkpoints, open findings and transcript. */
export const TeamRunPanel: React.FC<{ team: Team; initialTask?: string }> = ({ team, initialTask }) => {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const run = useTeamStore((s) => s.runs[team.id]);
  const [task, setTask] = useState(initialTask ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activeNow = isTeamRunRunning(team.id);
  const missing = missingMembers(team);
  const running = busy || (run?.running === true && activeNow);
  const blocked = running || !task.trim() || !!missing;
  const interrupted = run?.running === true && !activeNow;
  const paused = run?.paused === true || run?.phase === 'paused';

  const act = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try { await work(); } catch (e) {
      setError(e instanceof Error ? e.message : 'The run stopped.');
    } finally { setBusy(false); }
  };
  const start = async () => {
    const text = task.trim();
    if (text && !blocked) await act(() => runTeamInProject(team.id, text));
  };
  const resume = async () => { if (!running) await act(() => resumeTeamInProject(team.id)); };
  const retry = async () => { if (run && !running) await act(() => runTeamInProject(team.id, run.task)); };

  return (
    <View>
      <Text style={styles.section}>Run</Text>
      <TextInput testID="team-task" style={[styles.input, styles.multi]} multiline value={task} onChangeText={setTask} placeholder="What should the writer produce?" placeholderTextColor={colors.textMuted} accessibilityLabel="What should the team produce?" />
      {!!missing && <Text style={styles.meta} testID="team-needs-members">{missing}</Text>}
      <TouchableOpacity testID="team-run" onPress={start} disabled={blocked} style={[styles.runBtn, blocked && styles.disabled]}
        accessibilityRole="button" accessibilityLabel={running ? 'Team run in progress' : 'Run team'} accessibilityState={{ disabled: blocked, busy: running }}>
        {running ? <ActivityIndicator color={colors.primary} /> : <Text style={styles.runText}>Run team</Text>}
      </TouchableOpacity>
      {error && <ErrorState message={String(error)} />}
      {run && (
        <View testID="team-run-result">
          <RunHeader
            team={team} run={run} styles={styles} leader={true} busy={busy} interrupted={interrupted} paused={paused} running={running}
            onStop={() => stopTeamRun(team.id)} onResume={resume} onRetry={retry}
          />
          <CheckpointsCard marks={run.checkpoints ?? []} styles={styles} />
          {run.deliverable && <DeliverableCard deliverable={run.deliverable} styles={styles} />}
          {!!run.workstreams?.length && <WorkstreamsList workstreams={run.workstreams} styles={styles} />}
          <FindingsAndTranscript run={run} styles={styles} />
        </View>
      )}
    </View>
  );
};

const createStyles = (colors: ThemeColors, shadows: ThemeShadows) => ({
  section: { ...TYPOGRAPHY.h2, color: colors.text, marginTop: SPACING.lg, marginBottom: SPACING.sm },
  input: { ...TYPOGRAPHY.body, color: colors.text, backgroundColor: colors.surface, borderRadius: 8, borderWidth: 1, borderColor: colors.border, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, marginBottom: SPACING.sm },
  multi: { minHeight: 70, textAlignVertical: 'top' as const },
  runBtn: { backgroundColor: colors.primary, borderRadius: 8, alignItems: 'center' as const, justifyContent: 'center' as const, minHeight: SIZES.touchTarget, paddingVertical: SPACING.md },
  disabled: { opacity: 0.5 },
  runText: { ...TYPOGRAPHY.body, color: colors.background },
  verdict: { ...TYPOGRAPHY.body, color: colors.text, marginTop: SPACING.md },
  card: { backgroundColor: colors.surface, borderRadius: 10, padding: SPACING.md, marginTop: SPACING.sm, ...shadows.small },
  cardTitle: { ...TYPOGRAPHY.body, color: colors.text },
  passage: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  body: { ...TYPOGRAPHY.bodySmall, color: colors.textSecondary, marginTop: 2 },
  deliverableText: { ...TYPOGRAPHY.bodySmall, color: colors.text, marginTop: SPACING.sm },
  meta: { ...TYPOGRAPHY.metaSmall, color: colors.textMuted, marginTop: 4 },
  row: { flexDirection: 'row' as const, gap: SPACING.sm, marginTop: SPACING.sm },
  actionBtn: { borderWidth: 1, borderColor: colors.primary, borderRadius: 8, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, minHeight: SIZES.touchTarget, justifyContent: 'center' as const },
  actionText: { ...TYPOGRAPHY.bodySmall, color: colors.primary },
});
