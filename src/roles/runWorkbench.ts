/**
 * Workbench view model: turns the saved role run and team runs into plain, testable data for AgentWorkbench and
 * TeamRunPanel. It keeps the difference between thinking, running, paused, waiting for permission, failed and verified
 * done visible after a restart. Pure: every input is passed in.
 */
import type { RoleRunState } from './roleRunner';
import type { TeamCheckpoint, TeamDeliverable, TeamPhase } from '../teams/types';

export type WorkbenchState = 'idle' | 'thinking' | 'running' | 'paused' | 'awaiting_permission' | 'failed' | 'done' | 'partial';

export interface WorkbenchTask {
  id: string;
  title: string;
  status: string;
  dependsOn: string[];
  detail?: string;
}

export interface WorkbenchRun {
  id: string;
  source: 'role' | 'team';
  title: string;
  state: WorkbenchState;
  stateLabel: string;
  objectives: string[];
  tasks: WorkbenchTask[];
  activeTool: string | null;
  activeModel: string | null;
  approvals: string[];
  outputs: string[];
  checkpoints: string[];
  budget: string;
  evidence: string[];
  canPause: boolean;
  canResume: boolean;
  canRetry: boolean;
}

/** The parts of a saved team run the workbench reads. Kept structural so this file has no store import. */
export interface WorkbenchTeamRun {
  teamId: string;
  task: string;
  status: 'clean' | 'open' | 'error';
  rounds: number;
  paused?: boolean;
  running?: boolean;
  phase?: TeamPhase;
  modelId?: string;
  error?: string;
  deliverable?: TeamDeliverable;
  checkpoint?: TeamCheckpoint;
  checkpoints?: { at: string; phase: TeamPhase; label: string }[];
  journal?: { steps: Record<string, string> };
  workstreams?: { id: string; title: string; memberId: string; memberName: string; dependsOn: string[]; status: string; files: string[] }[];
  transcript?: { speakerId: string; kind: string }[];
  findings?: { status: 'open' | 'closed' }[];
}

export interface WorkbenchTeam { id: string; name: string; roundLimit: number; members: { id: string; name: string; agentId?: string }[] }

export interface WorkbenchInput {
  role: RoleRunState | null;
  teams: WorkbenchTeam[];
  teamRuns: Record<string, WorkbenchTeamRun | undefined>;
  /** Names of tools waiting for the person's approval right now. */
  pendingApprovals: string[];
  /** Team ids that are running in this app session. */
  activeTeamIds: string[];
  fallbackModel?: string;
}

const STATE_LABEL: Record<WorkbenchState, string> = {
  idle: 'Idle', thinking: 'Thinking', running: 'Running', paused: 'Paused',
  awaiting_permission: 'Waiting for your permission', failed: 'Failed', done: 'Verified done', partial: 'Partially done',
};

const formatMinutes = (ms: number): string => String(Math.round(ms / 60_000));
const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

function roleStateFor(role: RoleRunState, pendingCount: number): WorkbenchState {
  const tasks = role.queue.tasks;
  const done = tasks.filter((t) => t.status === 'done').length;
  if (role.running) {
    if (pendingCount > 0 || role.checkpoint?.phase === 'awaiting_permission') return 'awaiting_permission';
    return role.checkpoint?.phase === 'thinking' ? 'thinking' : 'running';
  }
  if (role.usage.stopped || role.stopReason !== null || role.checkpoint?.phase === 'paused') return 'paused';
  if (tasks.some((t) => t.status === 'failed')) return 'failed';
  if (tasks.some((t) => t.status === 'waiting')) return 'awaiting_permission';
  if (done > 0 && done === tasks.length) return 'done';
  return done > 0 ? 'partial' : 'idle';
}

function roleTasks(role: RoleRunState): WorkbenchTask[] {
  return role.queue.tasks.map((t, i) => ({
    id: t.id,
    title: role.goals[t.id] ?? t.id,
    status: t.status === 'waiting' ? 'awaiting permission' : t.status,
    dependsOn: i === 0 ? [] : [role.queue.tasks[i - 1].id],
    ...(t.question ? { detail: t.question } : t.error ? { detail: t.error } : {}),
  }));
}

function roleEvidence(role: RoleRunState, actions: { tool: string }[]): string[] {
  const done = role.queue.tasks.filter((t) => t.status === 'done').length;
  return [
    `Reviewer approved ${done} of ${plural(role.queue.tasks.length, 'task', 'tasks')}.`,
    actions.length ? `Changes made: ${actions.map((a) => a.tool).join(', ')}.` : 'No changing tool has run.',
    ...(role.stopReason ? [role.stopReason] : []),
  ];
}

/** View of the app's role runner, or null when no role has been started. */
export function roleWorkbenchView(role: RoleRunState | null, pendingApprovals: string[], fallbackModel?: string): WorkbenchRun | null {
  if (!role) return null;
  const state = roleStateFor(role, pendingApprovals.length);
  const receipts = role.receipts ?? [];
  const actions = receipts.filter((r) => r.risk !== 'read' && r.risk !== 'network' && r.status === 'ok');
  return {
    id: `role-${role.profile.id}`,
    source: 'role',
    title: `Role ${role.profile.name} (${role.profile.mode === 'action' ? 'action' : 'read-only'})`,
    state,
    stateLabel: STATE_LABEL[state],
    objectives: role.queue.tasks.map((t) => role.goals[t.id] ?? t.id),
    tasks: roleTasks(role),
    activeTool: role.running ? role.lastTool ?? null : null,
    activeModel: fallbackModel ?? null,
    approvals: state === 'awaiting_permission' ? pendingApprovals : [],
    outputs: Object.entries(role.results).map(([id, text]) => `${id}: ${text}`),
    checkpoints: [
      ...receipts.slice(-4).map((r) => `${r.tool} ${r.status}${r.resultPreview ? ` - ${r.resultPreview}` : ''}`),
      ...(role.stopReason ? [`Stopped: ${role.stopReason}`] : []),
    ],
    budget: `Steps ${role.usage.actions} of ${role.profile.limits.maxActions}. Minutes ${formatMinutes(role.usage.elapsedMs)} of ${role.profile.limits.maxMinutes}. Spend ${role.usage.spendCents} of ${role.profile.limits.maxSpendCents} cents.`,
    evidence: roleEvidence(role, actions),
    canPause: role.running,
    canResume: !role.running && (role.usage.stopped || role.stopReason !== null),
    canRetry: role.queue.tasks.some((t) => t.status === 'failed') || (state === 'paused' && Object.keys(role.results).length < role.queue.tasks.length),
  };
}

function teamStateFor(run: WorkbenchTeamRun, active: boolean, pendingCount: number): WorkbenchState {
  if (run.running && !active) return 'paused';
  if (run.running && active) {
    if (pendingCount > 0 || run.checkpoint?.phase === 'awaiting_permission') return 'awaiting_permission';
    return run.checkpoint?.phase === 'thinking' ? 'thinking' : 'running';
  }
  if (run.paused || run.phase === 'paused') return 'paused';
  if (run.status === 'error' || run.phase === 'failed') return 'failed';
  return run.status === 'clean' ? 'done' : 'partial';
}

function teamTasks(team: WorkbenchTeam, run: WorkbenchTeamRun): WorkbenchTask[] {
  const streams = run.workstreams ?? [];
  if (streams.length > 0) {
    return streams.map((w) => ({
      id: w.id, title: `${w.title} (${w.memberName})`,
      status: w.status === 'done' ? 'done' : w.status === 'failed' ? 'failed' : 'pending',
      dependsOn: w.dependsOn,
      ...(w.files.length ? { detail: `Files: ${w.files.join(', ')}` } : {}),
    }));
  }
  const transcript = run.transcript ?? [];
  return team.members.map((m, i) => ({
    id: m.id, title: m.name,
    status: transcript.some((e) => e.speakerId === m.id) ? 'done' : 'pending',
    dependsOn: i === 0 ? [] : [team.members[0].id],
  }));
}

function teamEvidence(run: WorkbenchTeamRun): string[] {
  const d = run.deliverable;
  const openCount = run.findings?.filter((f) => f.status === 'open').length ?? 0;
  const tests = d ? d.tests.map((t) => `${t.passed ? 'Passed' : 'Failed'}: ${t.name}`) : [];
  const head = d ? [`Deliverable ${d.status}, revision ${d.revision}, verified by ${d.verifiedBy}.`, ...tests] : ['No deliverable yet.'];
  return [...head, `Open findings: ${openCount}.`, ...(run.error ? [`Error: ${run.error}`] : [])];
}

/** View of one team run, with the member tasks, deliverable and evidence. */
export function teamWorkbenchView(args: { team: WorkbenchTeam; run: WorkbenchTeamRun; active: boolean; pendingApprovals: string[]; fallbackModel?: string }): WorkbenchRun {
  const { team, run, active, pendingApprovals, fallbackModel } = args;
  const state = teamStateFor(run, active, pendingApprovals.length);
  const d = run.deliverable;
  const steps = Object.keys(run.journal?.steps ?? {}).length;
  return {
    id: `team-${team.id}`,
    source: 'team',
    title: `${team.name}: ${run.task}`.slice(0, 100),
    state,
    stateLabel: STATE_LABEL[state],
    objectives: [run.task],
    tasks: teamTasks(team, run),
    activeTool: active ? run.checkpoint?.activeTool ?? null : null,
    activeModel: run.modelId ?? fallbackModel ?? null,
    approvals: state === 'awaiting_permission' ? pendingApprovals : [],
    outputs: d ? [d.title, ...d.artifacts.map((a) => a.path)] : [],
    checkpoints: (run.checkpoints ?? []).slice(-4).map((m) => m.label),
    budget: `Rounds ${run.rounds} of ${team.roundLimit}. Saved steps: ${steps}.`,
    evidence: teamEvidence(run),
    canPause: active && run.running === true,
    canResume: !active && (run.running === true || run.paused === true || run.phase === 'paused'),
    canRetry: !active,
  };
}

/** Every run related to one agent (its teams' runs) plus the app's role run. */
export function buildAgentWorkbench(input: WorkbenchInput, agentId: string): WorkbenchRun[] {
  const views: WorkbenchRun[] = [];
  const role = roleWorkbenchView(input.role, input.pendingApprovals, input.fallbackModel);
  if (role) views.push(role);
  for (const team of input.teams) {
    if (!team.members.some((m) => m.agentId === agentId)) continue;
    const run = input.teamRuns[team.id];
    if (!run) continue;
    views.push(teamWorkbenchView({ team, run, active: input.activeTeamIds.includes(team.id), pendingApprovals: input.pendingApprovals, fallbackModel: input.fallbackModel }));
  }
  return views;
}
