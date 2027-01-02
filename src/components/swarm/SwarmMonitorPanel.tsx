import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { Button } from '../Button';
import type { SwarmCheckpointState, SwarmSnapshot, SwarmTaskState, SwarmWorkerState } from '../../swarm/types';
import type { SwarmRuntime } from '../../swarm/swarmRuntime';

export interface SwarmMonitorPanelProps {
  runtime: SwarmRuntime;
  /** Optional app hook that saves to external storage. Defaults to the runtime's own checkpoint storage. */
  onSaveCheckpoint?: () => void | Promise<void>;
  title?: string;
}

const STATUS_LABEL: Record<SwarmSnapshot['status'], string> = {
  idle: 'Idle', running: 'Running', paused: 'Paused', done: 'Done', failed: 'Failed', stopped: 'Stopped',
};

function checkpointLabel(checkpoint: SwarmCheckpointState): string {
  if (checkpoint.status === 'saving') return 'Saving checkpoint…';
  if (checkpoint.status === 'saved') return checkpoint.savedAt ? `Checkpoint saved at ${new Date(checkpoint.savedAt).toLocaleTimeString()}.` : 'Checkpoint saved.';
  if (checkpoint.status === 'error') return `Checkpoint failed: ${checkpoint.error ?? 'unknown error'}`;
  return 'No checkpoint saved yet.';
}

function formatCost(value: number): string {
  return `$${value.toFixed(4)}`;
}

function TaskRow({ task, colors }: { task: SwarmTaskState; colors: ReturnType<typeof useTheme>['colors'] }) {
  const error = task.error;
  return (
    <View testID={`swarm-task-${task.id}`} style={[styles.row, { borderColor: colors.border }]}>
      <View style={styles.rowHead}>
        <Text style={[styles.rowTitle, { color: colors.text }]} numberOfLines={2}>{task.title}</Text>
        <Text testID={`swarm-task-status-${task.id}`} style={[styles.badge, { color: task.status === 'failed' ? colors.error : colors.primary, borderColor: colors.border }]}>
          {task.status}
        </Text>
      </View>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>Agent {task.agentId} · attempt {task.attempts}/{task.maxAttempts}</Text>
      {error ? <Text style={[styles.meta, { color: colors.error }]} numberOfLines={3}>{error}</Text> : null}
    </View>
  );
}

function WorkerRow({ worker, colors }: { worker: SwarmWorkerState; colors: ReturnType<typeof useTheme>['colors'] }) {
  return (
    <Text testID={`swarm-worker-${worker.id}`} style={[styles.meta, { color: colors.textSecondary }]}>
      {worker.id}: {worker.status}{worker.taskId ? ` on ${worker.taskId}` : ''}
    </Text>
  );
}

function CheckpointLine({ checkpoint, colors }: { checkpoint: SwarmCheckpointState; colors: ReturnType<typeof useTheme>['colors'] }) {
  return (
    <Text testID="swarm-checkpoint-status" style={[styles.meta, { color: checkpoint.status === 'error' ? colors.error : colors.textSecondary }]}>
      {checkpointLabel(checkpoint)}
    </Text>
  );
}

/** Accessible live monitor for one swarm runtime: run controls, worker/task state, budget and checkpoint status. */
export function SwarmMonitorPanel({ runtime, onSaveCheckpoint, title = 'Swarm monitor' }: SwarmMonitorPanelProps) {
  const { colors } = useTheme();
  const [state, setState] = useState<SwarmSnapshot>(() => runtime.getState());
  useEffect(() => runtime.subscribe(setState), [runtime]);
  const active = state.status === 'running' || state.status === 'paused';
  const saveCheckpoint = () => {
    const call = onSaveCheckpoint ? Promise.resolve(onSaveCheckpoint()) : runtime.saveCheckpoint();
    void call.catch(() => undefined);
  };
  const start = () => { void runtime.start().catch(() => undefined); };
  const memorySuffix = state.memory.namespaces.length ? ` (${state.memory.namespaces.join(', ')})` : '';
  return (
    <View testID="swarm-panel" style={[styles.container, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{title}</Text>
      <Text testID="swarm-status" accessibilityLiveRegion="polite" style={[styles.meta, { color: colors.text }]}>
        Status: {STATUS_LABEL[state.status]}{state.paused && state.status !== 'paused' ? ' (paused)' : ''}
      </Text>
      <Text testID="swarm-progress" accessibilityLiveRegion="polite" style={[styles.meta, { color: colors.textSecondary }]}>
        {`Progress: ${state.progress.completed}/${state.progress.total} tasks finished (${state.progress.percent}%)`}
      </Text>
      <Text testID="swarm-budget" style={[styles.meta, { color: state.budget.exceeded ? colors.error : colors.textSecondary }]}>
        {`Budget: ${state.budget.used.tokens}/${state.budget.limits.tokens} tokens · ${formatCost(state.budget.used.costUsd)}/${formatCost(state.budget.limits.costUsd)} · ${state.budget.used.toolCalls}/${state.budget.limits.toolCalls} tools · ${state.budget.used.wallMs} ms`}
      </Text>
      {state.budget.exceeded ? <Text testID="swarm-budget-exceeded" accessibilityRole="alert" style={[styles.meta, { color: colors.error }]}>{state.budget.exceeded}</Text> : null}
      <View style={styles.controls}>
        <Button title="Start" size="small" onPress={start} disabled={active} testID="swarm-start" />
        <Button title="Pause" size="small" variant="outline" onPress={() => runtime.pause()} disabled={state.status !== 'running'} testID="swarm-pause" />
        <Button title="Resume" size="small" variant="outline" onPress={() => runtime.resume()} disabled={state.status !== 'paused'} testID="swarm-resume" />
        <Button title="Stop all" size="small" variant="danger" onPress={() => { void runtime.stopAll(); }} disabled={!active} testID="swarm-stop" />
        <Button title="Save checkpoint" size="small" variant="outline" onPress={saveCheckpoint} testID="swarm-checkpoint" />
      </View>
      <CheckpointLine checkpoint={state.checkpoint} colors={colors} />
      <Text testID="swarm-memory" style={[styles.meta, { color: colors.textSecondary }]}>
        {`Shared memory: ${state.memory.entries} entries${memorySuffix}`}
      </Text>
      {state.error ? <Text testID="swarm-error" accessibilityRole="alert" style={[styles.meta, { color: colors.error }]}>{state.error}</Text> : null}
      <Text style={[styles.section, { color: colors.text }]}>Workers ({state.workers.length})</Text>
      {state.workers.map((worker) => <WorkerRow key={worker.id} worker={worker} colors={colors} />)}
      <Text style={[styles.section, { color: colors.text }]}>Tasks ({state.tasks.length})</Text>
      {state.tasks.map((task) => <TaskRow key={task.id} task={task} colors={colors} />)}
      <Text style={[styles.section, { color: colors.text }]}>Recent logs</Text>
      {state.logs.slice(-4).map((entry) => (
        <Text key={entry.seq} testID={`swarm-log-${entry.seq}`} style={[styles.meta, { color: entry.level === 'error' ? colors.error : colors.textSecondary }]} numberOfLines={2}>
          {entry.level.toUpperCase()} {entry.message}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { borderWidth: 1, borderRadius: 12, padding: SPACING.md, gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3 },
  meta: { ...TYPOGRAPHY.bodySmall },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  section: { ...TYPOGRAPHY.h3, marginTop: SPACING.sm },
  row: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm, gap: SPACING.xs },
  rowHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: SPACING.sm },
  rowTitle: { ...TYPOGRAPHY.body, flex: 1 },
  badge: { ...TYPOGRAPHY.bodySmall, borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.xs, paddingVertical: 1 },
});
