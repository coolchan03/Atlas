/** Stop, retry, pause and resume controls from the Work center, sent to the store that owns each kind of work. */
import { getDurableJob, pauseDurableJob, resumeDurableJob, retryDurableJob, stopDurableJob } from '../execution';
import { runLongRunControl } from '../longrun/service';
import { roleRunner, useRoleRunState } from '../roles/roleStore';
import { useTasks } from '../tasks/taskRegistry';
import { useTeamStore } from '../teams/store';
import { resumeTeamInProject, runTeamInProject, stopTeamRun } from '../teams/runner';
import type { WorkActionKind, WorkItem } from './types';

export interface ActionOutcome {
  note?: string;
}

async function runJobAction(jobId: string, kind: WorkActionKind): Promise<ActionOutcome> {
  // AG-024: Pause/Resume/Stop/Retry for a long-run ledger job controls the real long run, not just its ledger copy.
  const ledgerJob = await getDurableJob(jobId).catch(() => undefined);
  const longRunId = typeof ledgerJob?.meta?.longRunId === 'string' ? ledgerJob.meta.longRunId : '';
  if (longRunId) {
    runLongRunControl(longRunId, kind);
    return {};
  }
  if (kind === 'pause') { await pauseDurableJob(jobId); return {}; }
  if (kind === 'stop') { await stopDurableJob(jobId); return {}; }
  if (kind === 'resume') { await resumeDurableJob(jobId); return {}; }
  const job = await retryDurableJob(jobId);
  return job ? {} : { note: 'This job cannot be retried in its current state.' };
}

async function runTeamAction(item: WorkItem, kind: WorkActionKind): Promise<ActionOutcome> {
  const teamId = item.id.slice(5);
  const run = useTeamStore.getState().runs[teamId];
  if (kind === 'stop') {
    stopTeamRun(teamId);
    return { note: 'The team stops after its current step.' };
  }
  if (kind === 'resume') {
    await resumeTeamInProject(teamId);
    return { note: 'The team resumed from its last checkpoint.' };
  }
  if (!run) return { note: 'This team has no saved task to retry.' };
  await runTeamInProject(teamId, run.task);
  return {};
}

async function runRoleAction(kind: WorkActionKind): Promise<ActionOutcome> {
  await roleRunner.load();
  const state = useRoleRunState.getState().state;
  if (!state) return { note: 'No role run is saved.' };
  if (kind === 'pause' || kind === 'stop') { await roleRunner.stop(); return {}; }
  if (kind === 'resume') { await roleRunner.resume(); return {}; }
  await roleRunner.retryFailed();
  return {};
}

function runDeviceTaskAction(taskId: string, kind: WorkActionKind): ActionOutcome {
  const store = useTasks.getState();
  if (kind === 'stop') { store.cancel(taskId); return {}; }
  const started = store.retry(taskId);
  return started ? {} : { note: 'That task cannot be retried after the app restarted. Start it again from its own screen.' };
}

/** Run one control for a Work center item. Returns a plain note when the store has something to say. */
export async function runWorkItemAction(item: WorkItem, kind: WorkActionKind): Promise<ActionOutcome> {
  if (item.source === 'execution') return runJobAction(item.id.slice(4), kind);
  if (item.source === 'team') return runTeamAction(item, kind);
  if (item.source === 'role') return runRoleAction(kind);
  return runDeviceTaskAction(item.id.slice(5), kind);
}
