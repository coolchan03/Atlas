/**
 * Aggregates work from the shared durable ledger, teams, roles and device tasks into one list (audit H07).
 * Pure: callers pass the current store snapshots, so the Work center and tests decide the same status, owner,
 * checkpoint, completion proof and available controls for every task.
 */
import type { CompletionInput } from './completion';
import type { DurableJob, JobStep } from '../execution/types';
import type { RoleRunState } from '../roles/roleRunner';
import type { Task } from '../tasks/taskRegistry';
import type { Team } from '../teams/types';
import type { TeamRunRecord } from '../teams/store';
import { assessCompletion, completionFromJob, type CompletionContract } from './completion';
import { phaseFromTeamPhase, phaseReport, progressReport, type ProgressPhase, type ProgressReport } from './progress';
import { WORK_STATUS_LABEL, type WorkAction, type WorkFilter, type WorkItem, type WorkSource, type WorkStatus } from './types';

export interface WorkCenterInput {
  jobs?: DurableJob[];
  teams?: Team[];
  teamRuns?: Record<string, TeamRunRecord>;
  /** Team ids running in this app session; a saved running run outside this set was interrupted. */
  activeTeamIds?: string[];
  roleState?: RoleRunState | null;
  tasks?: Task[];
  now?: number;
}

const SOURCE_LABEL: Record<WorkSource, string> = {
  execution: 'Agent job', team: 'Team', role: 'Role worker', task: 'Device task',
};

const clip = (text: string, limit = 140): string => {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > limit ? `${clean.slice(0, limit - 1)}…` : clean;
};

function action(kind: WorkAction['kind'], label: string): WorkAction {
  return { kind, label };
}

function statusLabel(status: WorkStatus, interrupted?: boolean): string {
  if (interrupted && status === 'paused') return 'Paused (the app closed)';
  return WORK_STATUS_LABEL[status];
}

function jobActions(status: WorkStatus): WorkAction[] {
  if (status === 'queued' || status === 'running') return [action('pause', 'Pause'), action('stop', 'Stop')];
  if (status === 'paused') return [action('resume', 'Resume'), action('stop', 'Stop')];
  if (status === 'waiting_approval') return [action('stop', 'Stop')];
  if (status === 'blocked') return [action('resume', 'Resume')];
  if (status === 'failed' || status === 'stopped') return [action('retry', 'Retry')];
  return [];
}

const STEP_STATUS: Record<string, string> = {
  queued: 'waiting', running: 'running', pending_reconciliation: 'needs review', done: 'done', failed: 'failed', skipped: 'skipped',
};

/** One plain line for a ledger tool step: tool name, how it ended and a short result or error. */
export function toolStepLine(step: JobStep): string {
  const label = step.tool || step.title;
  const verified = step.status === 'done' && step.receipt?.verification === 'verified' ? ', verified' : '';
  const state = `${STEP_STATUS[step.status] ?? step.status}${verified}`;
  const detail = clip(step.receipt?.summary || step.output || step.error || '', 80);
  return detail ? `${label}: ${state} - ${detail}` : `${label}: ${state}`;
}

function jobItem(job: DurableJob, now: number): WorkItem {
  const toolSteps = job.steps.map(toolStepLine);
  return {
    id: `job-${job.id}`,
    source: 'execution',
    title: job.title,
    status: job.status,
    statusLabel: statusLabel(job.status),
    owner: job.owner?.agentId,
    ownerAgentId: job.owner?.agentId,
    ...(job.kind === 'chat' && job.owner?.chatId ? { chatId: job.owner.chatId } : {}),
    detail: job.activity ?? job.note ?? job.error,
    updatedAt: job.updatedAt,
    checkpoint: `Checkpoint version ${job.checkpointVersion}`,
    stalled: job.status === 'running' && now - job.updatedAt > 120_000,
    progress: progressReport(job, now),
    completion: completionFromJob(job),
    actions: jobActions(job.status),
    artifact: job.artifact ?? (typeof job.meta?.artifact === 'string' ? job.meta.artifact : undefined),
    evidence: job.evidence ?? [],
    ...(toolSteps.length ? { toolSteps } : {}),
    error: job.error,
  };
}

interface TeamStatusInput {
  run: TeamRunRecord;
  active: boolean;
}

function teamStatus({ run, active }: TeamStatusInput): { status: WorkStatus; interrupted: boolean } {
  if (run.running) {
    if (!active) return { status: 'paused', interrupted: true };
    if (run.phase === 'awaiting_permission') return { status: 'waiting_approval', interrupted: false };
    if (run.phase === 'paused') return { status: 'paused', interrupted: false };
    if (run.phase === 'failed') return { status: 'failed', interrupted: false };
    if (run.phase === 'done') return { status: 'done', interrupted: false };
    return { status: 'running', interrupted: false };
  }
  if (run.error || run.status === 'error') return { status: 'failed', interrupted: false };
  const deliverable = run.deliverable;
  if (deliverable) {
    const verified = deliverable.status === 'verified' && run.status === 'clean';
    return { status: verified ? 'done' : 'blocked', interrupted: false };
  }
  return { status: run.openFindings.length ? 'blocked' : 'done', interrupted: false };
}

function teamEvidence(run: TeamRunRecord): string[] {
  const deliverable = run.deliverable;
  if (!deliverable) return run.receipts?.filter((r) => r.status === 'ok').map((r) => `${r.tool}: ${clip(r.resultPreview, 80)}`) ?? [];
  const tests = deliverable.tests.map((test) => {
    const detail = test.detail ? ` - ${test.detail}` : '';
    const state = test.passed ? 'Passed' : 'Failed';
    return `${state}: ${test.name}${detail}`;
  });
  const open = deliverable.openFindings.map((finding) => `Open finding: ${finding}`);
  return [...tests, ...open];
}

function teamCompletion(run: TeamRunRecord, status: WorkStatus): CompletionContract {
  const deliverable = run.deliverable;
  const receiptActions = run.receipts?.filter((receipt) => receipt.status === 'ok').map((receipt) => `${receipt.tool}: ${clip(receipt.resultPreview, 60)}`) ?? [];
  const transcriptActions = run.transcript.slice(0, 6).map((entry) => `${entry.speakerName}: ${entry.kind}`);
  const traced = [...receiptActions, ...transcriptActions];
  const produced = deliverable ? [`Produced ${deliverable.kind} "${deliverable.title}" (revision ${deliverable.revision})`] : [];
  const actions = traced.length ? traced : produced;
  const verification = deliverable?.status === 'verified' ? 'verified' : deliverable?.status === 'blocked' ? 'failed' : 'unverified';
  return assessCompletion({
    state: status === 'failed' ? 'failed' : status === 'blocked' ? 'blocked' : status === 'done' ? 'done' : status === 'waiting_approval' ? 'waiting_approval' : status,
    acceptanceCriteria: [`Finish: ${run.task}`],
    executedActions: actions,
    artifact: deliverable?.title,
    verification,
    evidence: teamEvidence(run),
    blockedReasons: status === 'blocked' ? [...(deliverable?.openFindings ?? []), run.error ?? 'The team deliverable is not verified yet.'].filter(Boolean) : [],
  });
}

function teamItem(team: Team, run: TeamRunRecord, meta: { active: boolean; now: number }): WorkItem {
  const { active, now } = meta;
  const { status, interrupted } = teamStatus({ run, active });
  const at = Date.parse(run.checkpoints?.[run.checkpoints.length - 1]?.at ?? run.at) || now;
  const updatedAt = Number.isFinite(at) && at > 0 ? at : now;
  const progress = phaseReport({
    phase: status === 'blocked' || status === 'paused' || status === 'waiting_approval' ? 'waiting' : phaseFromTeamPhase(run.phase),
    running: status === 'running' && !interrupted,
    updatedAt,
    activity: run.checkpoint?.activeTool ? `Using ${run.checkpoint.activeTool}` : run.checkpoints?.[run.checkpoints.length - 1]?.label,
    done: status === 'done',
  }, now);
  const actions: WorkAction[] = [];
  if (status === 'running' || status === 'waiting_approval') actions.push(action('stop', 'Stop'));
  if (status === 'paused' || interrupted) actions.push(action('resume', 'Resume'));
  if (status === 'failed') actions.push(action('retry', 'Retry'));
  return {
    id: `team-${team.id}`,
    source: 'team',
    title: `${team.name}: ${run.task}`,
    status,
    statusLabel: statusLabel(status, interrupted),
    owner: team.members.map((member) => member.name).join(', '),
    detail: run.checkpoint?.activeTool ? `Using ${run.checkpoint.activeTool}` : run.checkpoints?.[run.checkpoints.length - 1]?.label ?? run.error,
    updatedAt,
    checkpoint: run.checkpoints?.length ? run.checkpoints[run.checkpoints.length - 1].label : `Round ${run.rounds}`,
    interrupted,
    stalled: progress.stalled,
    progress,
    completion: teamCompletion(run, status),
    actions,
    artifact: run.deliverable?.title,
    evidence: teamEvidence(run),
    error: run.error,
  };
}

interface RoleStatusInput {
  state: RoleRunState;
  current?: RoleRunState['queue']['tasks'][number];
}

function roleStatus({ state, current }: RoleStatusInput): WorkStatus {
  const phase = state.checkpoint?.phase;
  if (state.running) {
    if (phase === 'awaiting_permission') return 'waiting_approval';
    if (phase === 'failed') return 'failed';
    if (phase === 'done') return 'done';
    if (phase === 'paused') return 'paused';
    return 'running';
  }
  if (current?.status === 'waiting') return 'waiting_approval';
  const tasks = state.queue.tasks;
  if (phase === 'failed' || tasks.some((task) => task.status === 'failed')) return 'failed';
  if (tasks.length > 0 && tasks.every((task) => task.status === 'done' || task.status === 'waiting')) return 'done';
  return 'paused';
}

function roleCompletion(state: RoleRunState, status: WorkStatus): CompletionContract {
  const criteria = state.queue.tasks.map((task) => state.goals[task.id]).filter(Boolean).map((goal) => `Finish: ${goal}`);
  const actions = (state.receipts ?? []).filter((receipt) => receipt.status === 'ok').map((receipt) => `${receipt.tool}: ${clip(receipt.resultPreview, 60)}`);
  const results = Object.values(state.results).filter((text) => text.trim());
  return assessCompletion({
    state: ROLE_COMPLETION_STATE[status] ?? 'running',
    acceptanceCriteria: criteria.length ? criteria : [state.profile.name],
    executedActions: actions,
    artifact: results[0] ? clip(results[results.length - 1], 80) : undefined,
    verification: 'unverified',
    evidence: results.slice(0, 3).map((text) => clip(text, 120)),
    blockedReasons: status === 'failed' && state.stopReason ? [state.stopReason] : [],
  });
}

const ROLE_PROGRESS_PHASE: Partial<Record<WorkStatus, ProgressPhase>> = { waiting_approval: 'waiting', running: 'tool_use', done: 'committed' };
const ROLE_COMPLETION_STATE: Partial<Record<WorkStatus, CompletionInput['state']>> = { done: 'done', failed: 'failed', paused: 'paused', waiting_approval: 'waiting_approval' };

function currentRoleTask(state: RoleRunState): RoleRunState['queue']['tasks'][number] | undefined {
  const tasks = state.queue.tasks;
  return tasks.find((task) => task.status === 'running' || task.status === 'waiting') ?? tasks.find((task) => task.status === 'pending');
}

function roleActionsFor(state: RoleRunState, status: WorkStatus): WorkAction[] {
  if (state.running) return [action('pause', 'Pause')];
  if (status === 'failed') return [action('retry', 'Retry')];
  if (status !== 'done') return [action('resume', 'Resume'), action('retry', 'Retry')];
  return [];
}

function roleDetail(state: RoleRunState, goal?: string): string | undefined {
  if (state.stopReason) return state.stopReason;
  if (state.lastTool) return `Last tool: ${state.lastTool}`;
  return goal ? `Task: ${goal}` : undefined;
}

function roleProgressFor(input: { state: RoleRunState; status: WorkStatus; goal?: string; now: number }): ProgressReport {
  const { state, status, goal, now } = input;
  return phaseReport({
    phase: ROLE_PROGRESS_PHASE[status] ?? 'unknown',
    running: state.running,
    updatedAt: state.checkpoint?.updatedAt || now,
    activity: roleDetail(state, goal),
    done: status === 'done',
  }, now);
}

function roleItem(state: RoleRunState, now: number): WorkItem {
  const current = currentRoleTask(state);
  const goal = current ? state.goals[current.id] : undefined;
  const status = roleStatus({ state, current });
  const progress = roleProgressFor({ state, status, goal, now });
  const goalPart = goal ? `: ${goal}` : '';
  return {
    id: `role-${state.profile.id}`,
    source: 'role',
    title: `${state.profile.name}${goalPart}`,
    status,
    statusLabel: statusLabel(status),
    owner: state.profile.name,
    detail: roleDetail(state, goal),
    updatedAt: state.checkpoint?.updatedAt || now,
    checkpoint: state.checkpoint ? `Task ${state.checkpoint.taskId ?? 'none'}, attempt ${state.checkpoint.attempt}` : 'No checkpoint yet',
    stalled: progress.stalled,
    progress,
    completion: roleCompletion(state, status),
    actions: roleActionsFor(state, status),
    evidence: (state.receipts ?? []).filter((receipt) => receipt.status === 'ok').slice(-4).map((receipt) => `${receipt.tool}: ${clip(receipt.resultPreview, 80)}`),
    error: status === 'failed' ? state.stopReason ?? current?.error : current?.status === 'failed' ? current.error : undefined,
  };
}

const TASK_STATUS: Record<Task['status'], WorkStatus> = {
  queued: 'queued', running: 'running', done: 'done', failed: 'failed', cancelled: 'stopped', interrupted: 'paused',
};

const TASK_PHASE: Partial<Record<WorkStatus, ProgressPhase>> = { done: 'committed', running: 'tool_use' };
const TASK_COMPLETION_STATE: Record<WorkStatus, CompletionInput['state']> = {
  queued: 'queued', running: 'running', waiting_approval: 'waiting_approval', paused: 'paused', blocked: 'blocked', failed: 'failed', done: 'done', stopped: 'stopped',
};

function taskPct(task: Task): string {
  if (typeof task.total !== 'number' || task.total <= 0 || typeof task.completed !== 'number') return '';
  return ` (${Math.min(100, Math.round((task.completed / task.total) * 100))}%)`;
}

function taskActionsFor(task: Task): WorkAction[] {
  const actions: WorkAction[] = [];
  if ((task.status === 'running' || task.status === 'queued') && !task.cancelRequested) actions.push(action('stop', 'Stop'));
  if ((task.status === 'failed' && task.retryable) || task.status === 'interrupted') actions.push(action('retry', 'Retry'));
  return actions;
}

function taskCompletionFor(task: Task, title: string, status: WorkStatus): CompletionContract {
  const pct = taskPct(task);
  const executed = task.status === 'done' ? ['Task reported finished.'] : task.stage ? [`Stage: ${task.stage}${pct}`] : [];
  return assessCompletion({
    state: TASK_COMPLETION_STATE[status],
    acceptanceCriteria: [`Finish: ${title}`],
    executedActions: executed,
    verification: 'unverified',
    evidence: task.checkpoint ? [`Checkpoint: ${task.checkpoint}`] : [],
  });
}

function taskProgressFor(task: Task, status: WorkStatus): ProgressReport {
  return phaseReport(
    { phase: TASK_PHASE[status] ?? 'unknown', running: task.status === 'running', updatedAt: task.updatedAt, activity: task.stage, done: task.status === 'done' },
    Date.now(),
    Number.MAX_SAFE_INTEGER,
  );
}

function taskItem(task: Task): WorkItem {
  const status = TASK_STATUS[task.status];
  const title = task.protectedScope ? 'Protected item' : task.title;
  const stageDetail = task.stage ? `${task.stage}${taskPct(task)}` : task.error;
  const detail = task.cancelRequested ? 'Stopping at the next safe point.' : stageDetail;
  return {
    id: `task-${task.id}`,
    source: 'task', title, status, statusLabel: statusLabel(status),
    owner: task.model ? `Model: ${task.model}` : undefined,
    detail, updatedAt: task.updatedAt, checkpoint: task.checkpoint, stalled: false,
    progress: taskProgressFor(task, status),
    completion: taskCompletionFor(task, title, status),
    actions: taskActionsFor(task),
    evidence: task.checkpoint ? [`Checkpoint: ${task.checkpoint}`] : [],
    error: task.error,
  };
}

const STATUS_ORDER: Record<WorkStatus, number> = {
  running: 0, waiting_approval: 1, paused: 2, blocked: 3, queued: 4, failed: 5, stopped: 6, done: 7,
};

/** Build the one Work center list from all work stores. Pure. */
export function aggregateWorkItems(input: WorkCenterInput): WorkItem[] {
  const now = input.now ?? Date.now();
  const active = new Set(input.activeTeamIds ?? []);
  const items: WorkItem[] = [
    ...(input.jobs ?? []).map((job) => jobItem(job, now)),
    ...(input.teams ?? []).flatMap((team) => {
      const run = input.teamRuns?.[team.id];
      return run ? [teamItem(team, run, { active: active.has(team.id), now })] : [];
    }),
    ...(input.roleState ? [roleItem(input.roleState, now)] : []),
    ...(input.tasks ?? []).map(taskItem),
  ];
  return items.sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.updatedAt - a.updatedAt);
}

/** Count of work items per filter, for the Work center tabs. Pure. */
export function workCounts(items: WorkItem[]): Record<WorkFilter, number> {
  const counts: Record<WorkFilter, number> = { all: items.length, active: 0, waiting_approval: 0, blocked: 0, failed: 0, done: 0 };
  for (const item of items) {
    if (item.status === 'running' || item.status === 'queued' || item.status === 'paused') counts.active += 1;
    else if (item.status === 'waiting_approval') counts.waiting_approval += 1;
    else if (item.status === 'blocked') counts.blocked += 1;
    else if (item.status === 'failed') counts.failed += 1;
    else if (item.status === 'done') counts.done += 1;
  }
  return counts;
}

/** Filter items by a Work center tab. Pure. */
export function filterWorkItems(items: WorkItem[], filter: WorkFilter): WorkItem[] {
  if (filter === 'all') return items;
  if (filter === 'active') return items.filter((item) => ['running', 'queued', 'paused'].includes(item.status));
  return items.filter((item) => item.status === filter);
}

/** The source label shown beside an item. */
export const workSourceLabel = (source: WorkSource): string => SOURCE_LABEL[source];
