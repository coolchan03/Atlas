import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { useAgentStore } from '../stores/agentStore';
import { useAppStore } from '../stores/appStore';
import { agentSettings, uniqueMemories } from '../configuration/checkpoints';
import { AgentLabPanel } from './AgentLabPanel';
import { ConfigurationCheckpoints } from './ConfigurationCheckpoints';
import { FONT_SIZE, SPACING } from '../constants';
import { SIZES } from '../design/tokens';
import { useRoleRunState, roleRunner } from '../roles/roleStore';
import { buildAgentWorkbench, type WorkbenchRun } from '../roles/runWorkbench';
import { useTeamStore } from '../teams/store';
import { isTeamRunRunning, resumeTeamInProject, runTeamInProject, stopTeamRun } from '../teams/runner';
import { useToolApprovalRequests } from '../services/tools/toolApprovalRequests';

/** The real run workbench for one agent: objectives, tasks, active tool, approvals, budget, checkpoints and evidence. */
function AgentRunWorkbench({ agentId }: { agentId: string }) {
  const { colors } = useTheme();
  const role = useRoleRunState((s) => s.state);
  const teams = useTeamStore((s) => s.teams);
  const runs = useTeamStore((s) => s.runs);
  const pendingRequests = useToolApprovalRequests((s) => s.pending);
  const activeModelId = useAppStore((s) => s.activeModelId ?? undefined);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const activeTeamIds = teams.filter((t) => isTeamRunRunning(t.id)).map((t) => t.id);
  const views = buildAgentWorkbench({
    role, teams, teamRuns: runs, activeTeamIds,
    pendingApprovals: pendingRequests.map((r) => r.tool), fallbackModel: activeModelId,
  }, agentId);
  if (views.length === 0) return null;

  const act = async (key: string, work: () => Promise<unknown>) => {
    setBusy(key);
    setError(null);
    try { await work(); } catch (e) {
      setError(e instanceof Error ? e.message : 'The action did not finish.');
    } finally { setBusy(null); }
  };
  const onAction = async (view: WorkbenchRun, kind: 'pause' | 'resume' | 'retry') => {
    const teamId = view.id.startsWith('team-') ? view.id.slice(5) : '';
    await act(`${view.id}-${kind}`, async () => {
      if (view.source === 'role') {
        await roleRunner.load();
        if (kind === 'pause') await roleRunner.stop();
        else if (kind === 'resume') await roleRunner.resume();
        else await roleRunner.retryFailed();
        return;
      }
      if (kind === 'pause') { stopTeamRun(teamId); return; }
      if (kind === 'resume') { await resumeTeamInProject(teamId); return; }
      await runTeamInProject(teamId, view.objectives[0] ?? '');
    });
  };

  return (
    <View style={styles.panel} testID="agent-workbench-runs">
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Active work</Text>
      {!!error && <Text accessibilityRole="alert" testID="workbench-error" style={[styles.line, { color: colors.error }]}>{error}</Text>}
      {views.map((view) => (
        <View key={view.id} testID={`workbench-run-${view.id}`} style={[styles.runCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.runTitle, { color: colors.text }]}>{view.title}</Text>
          <Text testID={`workbench-state-${view.id}`} style={[styles.state, { color: colors.primary }]}>{view.stateLabel}</Text>
          {view.objectives.length > 0 && <Text style={[styles.line, { color: colors.textSecondary }]}>Goal: {view.objectives.join('; ')}</Text>}
          {view.tasks.map((task) => (
            <Text key={task.id} style={[styles.line, { color: colors.textSecondary }]}>
              - {task.title} [{task.status}]{task.dependsOn.length ? ` (after ${task.dependsOn.join(', ')})` : ''}{task.detail ? ` - ${task.detail}` : ''}
            </Text>
          ))}
          <Text style={[styles.line, { color: colors.textMuted }]}>Tool: {view.activeTool ?? 'none'}. Model: {view.activeModel ?? 'the active model'}.</Text>
          {view.approvals.length > 0 && <Text style={[styles.line, { color: colors.textSecondary }]}>Waiting for approval: {view.approvals.join(', ')}</Text>}
          <Text style={[styles.line, { color: colors.textMuted }]}>{view.budget}</Text>
          {view.outputs.map((out, i) => (
            <Text key={`out-${i}`} style={[styles.line, { color: colors.textSecondary }]}>Output: {out}</Text>
          ))}
          {view.checkpoints.length > 0 && <Text style={[styles.line, { color: colors.textMuted }]}>Checkpoints: {view.checkpoints.join(' | ')}</Text>}
          {view.evidence.map((line, i) => (
            <Text key={`ev-${i}`} style={[styles.line, { color: colors.textSecondary }]}>Evidence: {line}</Text>
          ))}
          <View style={styles.buttons}>
            {view.canPause && (
              <TouchableOpacity testID={`workbench-pause-${view.id}`} disabled={!!busy} accessibilityRole="button" accessibilityLabel={`Pause ${view.title}`} accessibilityState={{ disabled: !!busy, busy: busy === `${view.id}-pause` }} onPress={() => onAction(view, 'pause')} style={[styles.action, { borderColor: colors.border }]}>
                <Text style={[styles.actionText, { color: colors.text }]}>{busy === `${view.id}-pause` ? 'Stopping...' : 'Pause'}</Text>
              </TouchableOpacity>
            )}
            {view.canResume && (
              <TouchableOpacity testID={`workbench-resume-${view.id}`} disabled={!!busy} accessibilityRole="button" accessibilityLabel={`Resume ${view.title}`} accessibilityState={{ disabled: !!busy, busy: busy === `${view.id}-resume` }} onPress={() => onAction(view, 'resume')} style={[styles.action, { borderColor: colors.border }]}>
                <Text style={[styles.actionText, { color: colors.primary }]}>{busy === `${view.id}-resume` ? 'Resuming...' : 'Resume'}</Text>
              </TouchableOpacity>
            )}
            {view.canRetry && (
              <TouchableOpacity testID={`workbench-retry-${view.id}`} disabled={!!busy} accessibilityRole="button" accessibilityLabel={`Retry ${view.title}`} accessibilityState={{ disabled: !!busy, busy: busy === `${view.id}-retry` }} onPress={() => onAction(view, 'retry')} style={[styles.action, { borderColor: colors.border }]}>
                <Text style={[styles.actionText, { color: colors.primary }]}>{busy === `${view.id}-retry` ? 'Starting...' : 'Retry'}</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      ))}
    </View>
  );
}

export function AgentWorkbench({ agentId, onRestore }: { agentId: string; onRestore: () => void }) {
  const { colors } = useTheme();
  const agent = useAgentStore(s => s.agents.find(a => a.id === agentId));
  if (!agent) return null;
  const update = useAgentStore.getState().updateAgent;
  const read = () => useAgentStore.getState().getAgent(agentId) ?? agent;
  const changeMemory = (index: number, previous: string, next: string) => {
    const current = read().memories ?? [];
    if (current[index] !== previous) return;
    update(agentId, { memories: current.flatMap((m, i) => i !== index ? [m] : next.trim() ? [next.trim().slice(0, 2000)] : []) });
  };
  return <View style={styles.panel}>
    <AgentRunWorkbench agentId={agentId} />
    <ConfigurationCheckpoints history={agent.configurationHistory} readSaved={() => agentSettings(read())} save={configurationHistory => update(agentId, { configurationHistory })} restore={saved => {
      const settings = agentSettings(read());
      const clearMissing = Object.fromEntries(Object.keys(settings).filter(k => !(k in saved)).map(k => [k, undefined]));
      update(agentId, { ...settings, ...saved, ...clearMissing });
      onRestore();
    }} />
    <AgentLabPanel agentId={agentId} />
    {!!agent.memories?.length && <View style={styles.panel}>
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Remembered about you</Text>
      <Text style={{ color: colors.textSecondary }}>Edit a memory, delete it, or consolidate exact duplicates.</Text>
      <TouchableOpacity onPress={() => update(agentId, { memories: uniqueMemories(read().memories ?? []) })} accessibilityRole="button" accessibilityLabel="Consolidate duplicate memories" style={styles.consolidate}><Text style={{ color: colors.primary }}>Consolidate duplicates</Text></TouchableOpacity>
      {agent.memories.map((m, i) => <View key={`${i}-${m}`} style={styles.row}>
        <TextInput defaultValue={m} multiline style={[styles.memory, { color: colors.text }]} onEndEditing={e => changeMemory(i, m, e.nativeEvent.text)} accessibilityLabel={`Edit memory ${i + 1}`} />
        <TouchableOpacity style={styles.delete} accessibilityRole="button" accessibilityLabel={`Delete memory ${i + 1}`} onPress={() => changeMemory(i, m, '')}><Icon name="x" size={16} color={colors.error} /></TouchableOpacity>
      </View>)}
    </View>}
  </View>;
}
const styles = StyleSheet.create({
  panel: { gap: 8, paddingVertical: 8 },
  title: { fontSize: FONT_SIZE.subtitle, fontWeight: '400' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  memory: { flex: 1, fontSize: FONT_SIZE.subtitle },
  delete: { minWidth: SIZES.touchTarget, minHeight: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center' },
  consolidate: { minHeight: SIZES.touchTarget, justifyContent: 'center', alignSelf: 'flex-start' },
  runCard: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm, gap: 2 },
  runTitle: { fontSize: FONT_SIZE.compact, fontWeight: '400' },
  state: { fontSize: FONT_SIZE.compact },
  line: { fontSize: FONT_SIZE.compact },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs, marginTop: SPACING.xs },
  action: { borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs, minHeight: SIZES.touchTarget, justifyContent: 'center' },
  actionText: { fontSize: FONT_SIZE.compact },
});
