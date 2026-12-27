/**
 * The app's one role runner, saved to device storage, and a thin projection of its state for the status card.
 * The runner owns the state; the store only mirrors it for the screen (see `onChange`). Each step is one turn of the
 * chat tool loop (roleStep.ts); each completed tool call saves a receipt through the runner as it happens.
 * Every role run is also mirrored into the shared durable execution ledger (audit A01).
 */
import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { RoleRunner, type RoleLedger, type RoleRunState } from './roleRunner';
import { makeStepExecutor } from './roleStep';
import { alertRoleChange } from './roleAlerts';
import { clipFlowText, createOrResumeFlowJobResult, updateFlowJob } from '../execution/flowJobs';
import { LedgerUnavailableError } from '../execution/ledgerCore';
import type { DurableJob, JobStatus } from '../execution/types';

const STORAGE_KEY = 'atlas.roleRunner.v1';

export const useRoleRunState = create<{ state: RoleRunState | null }>(() => ({ state: null }));

/** The shared ledger status for a role run state. */
function ledgerStatusFor(state: RoleRunState): JobStatus {
  const phase = state.checkpoint?.phase;
  if (state.running) {
    if (phase === 'awaiting_permission') return 'waiting_approval';
    if (phase === 'paused') return 'paused';
    if (phase === 'failed') return 'failed';
    if (phase === 'done') return 'done';
    return 'running';
  }
  const tasks = state.queue.tasks;
  if (tasks.some((t) => t.status === 'waiting')) return 'waiting_approval';
  if (tasks.some((t) => t.status === 'failed')) return 'failed';
  if (tasks.length > 0 && tasks.every((t) => t.status === 'done')) return 'done';
  if (state.usage.stopped || state.stopReason) return 'paused';
  return 'queued';
}

/** The patch that mirrors the latest role state into the shared ledger. */
function ledgerPatch(state: RoleRunState): Partial<DurableJob> {
  const status = ledgerStatusFor(state);
  const failedTask = state.queue.tasks.find((t) => t.status === 'failed');
  const waiting = state.queue.tasks.find((t) => t.status === 'waiting');
  const results = state.queue.tasks
    .map((t) => state.results[t.id])
    .filter((text): text is string => typeof text === 'string' && text.trim().length > 0);
  return {
    status,
    activity: state.running ? (state.lastTool ? `Using ${state.lastTool}` : state.checkpoint?.phase === 'thinking' ? 'Thinking' : undefined) : undefined,
    checkpoint: { taskId: state.checkpoint?.taskId ?? '', attempt: state.checkpoint?.attempt ?? 0, phase: state.checkpoint?.phase ?? 'idle', actions: state.usage.actions },
    usage: { steps: state.usage.actions, toolCalls: (state.receipts ?? []).length, tokens: 0 },
    ...(status === 'failed'
      ? { error: state.stopReason ?? failedTask?.error ?? 'The role stopped with an error.' }
      : { error: undefined }),
    ...(status === 'done' ? { result: clipFlowText(results.join('\n\n'), 3000) } : {}),
    ...(status === 'waiting_approval' && waiting?.question ? { note: waiting.question } : {}),
    ...(status === 'paused' ? { note: state.stopReason ?? 'Paused. Resume continues from the saved task.' } : {}),
  };
}

export const roleLedger: RoleLedger = {
  async begin(profile, goals) {
    const id = `role:${profile.id}:${Date.now().toString(36)}`;
    const started = await createOrResumeFlowJobResult({
      id, kind: 'role', title: `Role: ${profile.name} (${goals.length} task${goals.length === 1 ? '' : 's'})`,
      budget: { maxSteps: profile.limits.maxActions, maxDurationMs: profile.limits.maxMinutes * 60_000 },
    });
    if (!started.ok) throw new LedgerUnavailableError(started.error, started.code);
    return started.jobId;
  },
  async sync(jobId, state) {
    const updated = await updateFlowJob(jobId, ledgerPatch(state));
    if (!updated.ok) throw new LedgerUnavailableError(updated.error, updated.code);
  },
};

export const roleRunner = new RoleRunner({
  storage: {
    load: () => AsyncStorage.getItem(STORAGE_KEY),
    save: (value) => AsyncStorage.setItem(STORAGE_KEY, value),
  },
  execute: makeStepExecutor({ onReceipt: (receipt) => roleRunner.recordReceipt(receipt) }),
  now: () => Date.now(),
  ledger: roleLedger,
  // The runner mutates its state in place, so the projection gets a copy: a new reference is what makes the card re-render.
  // Hand-off notices (a question, a stop, the end of the list) go to the phone once each.
  onChange: (state) => { useRoleRunState.setState({ state: state ? { ...state } : null }); alertRoleChange(state); },
});
