import { buildAgentWorkbench, roleWorkbenchView, teamWorkbenchView, type WorkbenchTeamRun } from '../../../src/roles/runWorkbench';
import type { RoleRunState } from '../../../src/roles/roleRunner';
import { makeRoleProfile } from '../../../src/roles/roleProfile';

const profile = (mode: 'read-only' | 'action' = 'action') => {
  const made = makeRoleProfile({ id: 'worker', name: 'Worker', limits: { maxMinutes: 30, maxActions: 5, maxSpendCents: 100 }, tools: ['calculator'], mode });
  if (!made.ok) throw new Error(made.error);
  return made.profile;
};

const roleState = (over: Partial<RoleRunState> = {}): RoleRunState => ({
  profile: profile(),
  goals: { t1: 'First job', t2: 'Second job' },
  results: { t1: 'First result' },
  queue: {
    tasks: [
      { id: 't1', status: 'done', attempts: 1, maxAttempts: 3 },
      { id: 't2', status: 'pending', attempts: 0, maxAttempts: 3 },
    ],
  },
  usage: { elapsedMs: 120_000, actions: 1, spendCents: 10, stopped: false },
  running: false,
  stopReason: null,
  receipts: [{ id: 'r1', key: 't1:1:0', taskId: 't1', attempt: 1, tool: 'manage_document', argsHash: 'a', risk: 'write', status: 'ok', at: 5, resultPreview: 'Saved the note.' }],
  lastTool: 'manage_document',
  ...over,
});

const team = { id: 'team-1', name: 'Review team', roundLimit: 3, members: [{ id: 'a', name: 'Writer', agentId: 'writer' }, { id: 'r', name: 'Reviewer' }] };

const teamRun = (over: Partial<WorkbenchTeamRun> = {}): WorkbenchTeamRun => ({
  teamId: 'team-1', task: 'Write the report', status: 'clean', rounds: 2,
  transcript: [{ speakerId: 'a', kind: 'draft' }, { speakerId: 'r', kind: 'review' }],
  findings: [],
  deliverable: {
    id: 'd1', kind: 'document', title: 'Review team: Write the report', content: 'Final text', revision: 2, status: 'verified',
    verifiedBy: 'reviewer', tests: [{ name: 'Banned words', passed: true }], openFindings: [], artifacts: [], createdAt: '2026-01-01T00:00:00.000Z',
  },
  checkpoints: [{ at: '2026-01-01T00:00:00.000Z', phase: 'thinking', label: 'Round 0: thinking · a' }],
  journal: { steps: { draft: 'x', 'review:1': 'y' } },
  modelId: 'model-1',
  ...over,
});

describe('AG20 run workbench model', () => {
  it('shows a running role with its tasks, dependency order, budget and evidence', () => {
    const view = roleWorkbenchView(roleState({ running: true, checkpoint: { taskId: 't2', attempt: 1, phase: 'thinking', updatedAt: 1 } }), [], 'model-x')!;
    expect(view).toMatchObject({ source: 'role', state: 'thinking', stateLabel: 'Thinking', activeModel: 'model-x' });
    expect(view.tasks.map((t) => [t.id, t.dependsOn])).toEqual([['t1', []], ['t2', ['t1']]]);
    expect(view.budget).toContain('Steps 1 of 5');
    expect(view.budget).toContain('Minutes 2 of 30');
    expect(view.evidence[0]).toContain('Reviewer approved 1 of 2 tasks');
    expect(view.evidence[1]).toContain('Changes made: manage_document');
    expect(view.outputs).toEqual(['t1: First result']);
    expect(view.canPause).toBe(true);
    expect(view.activeTool).toBe('manage_document');
  });

  it('separates waiting for permission, paused and failed states and offers the right actions', () => {
    const waiting = roleWorkbenchView(roleState({ running: true }), ['manage_document'])!;
    expect(waiting).toMatchObject({ state: 'awaiting_permission', approvals: ['manage_document'] });
    expect(waiting.canPause).toBe(true);

    const paused = roleWorkbenchView(roleState({ stopReason: 'Stopped by the person.', usage: { elapsedMs: 0, actions: 1, spendCents: 0, stopped: true }, checkpoint: { taskId: null, attempt: 0, phase: 'paused', updatedAt: 1 } }), [])!;
    expect(paused.state).toBe('paused');
    expect(paused.canResume).toBe(true);
    expect(paused.canRetry).toBe(true);

    const failed = roleWorkbenchView(roleState({
      queue: { tasks: [{ id: 't1', status: 'failed', attempts: 3, maxAttempts: 3, error: 'no signal' }] }, results: {}, lastTool: null,
    }), [])!;
    expect(failed.state).toBe('failed');
    expect(failed.tasks[0].detail).toBe('no signal');
    expect(failed.canRetry).toBe(true);
    expect(failed.canResume).toBe(false);

    const finished = roleWorkbenchView(roleState({ queue: { tasks: [{ id: 't1', status: 'done', attempts: 1, maxAttempts: 3 }] }, checkpoint: { taskId: null, attempt: 0, phase: 'done', updatedAt: 1 } }), [])!;
    expect(finished).toMatchObject({ state: 'done', stateLabel: 'Verified done' });
    expect(finished.canPause).toBe(false);
    expect(roleWorkbenchView(null, [])).toBeNull();
  });

  it('shows verified done, partial, interrupted and awaiting states for team runs', () => {
    const done = teamWorkbenchView({ team, run: teamRun(), active: false, pendingApprovals: [], fallbackModel: 'fallback' });
    expect(done).toMatchObject({ id: 'team-team-1', state: 'done', stateLabel: 'Verified done', activeModel: 'model-1' });
    expect(done.tasks.map((t) => [t.id, t.status])).toEqual([['a', 'done'], ['r', 'done']]);
    expect(done.evidence).toContain('Deliverable verified, revision 2, verified by reviewer.');
    expect(done.evidence).toContain('Passed: Banned words');
    expect(done.outputs[0]).toBe('Review team: Write the report');
    expect(done.budget).toContain('Rounds 2 of 3');
    expect(done.budget).toContain('Saved steps: 2');
    expect(done.canRetry).toBe(true);

    const interrupted = teamWorkbenchView({ team, run: teamRun({ running: true, phase: 'thinking', status: 'open' }), active: false, pendingApprovals: [] });
    expect(interrupted.state).toBe('paused');
    expect(interrupted.canResume).toBe(true);
    expect(interrupted.canPause).toBe(false);

    const waiting = teamWorkbenchView({ team, run: teamRun({ running: true, phase: 'running', status: 'open', checkpoint: { phase: 'running', round: 1, transcript: [], findings: [], receipts: [], stepsDone: 1, updatedAt: 'now', activeTool: 'read_file' } }), active: true, pendingApprovals: ['read_file'] });
    expect(waiting).toMatchObject({ state: 'awaiting_permission', activeTool: 'read_file', approvals: ['read_file'] });
    expect(waiting.canPause).toBe(true);

    const partial = teamWorkbenchView({ team, run: teamRun({ status: 'open' }), active: false, pendingApprovals: [] });
    expect(partial.state).toBe('partial');
    const failed = teamWorkbenchView({ team, run: teamRun({ status: 'error', error: 'boom' }), active: false, pendingApprovals: [] });
    expect(failed.state).toBe('failed');
    expect(failed.evidence).toContain('Error: boom');
  });

  it('shows parallel workstreams as tasks with dependencies, and lists only runs for this agent', () => {
    const run = teamRun({
      workstreams: [
        { id: 'w1', title: 'Draft', memberId: 'a', memberName: 'Writer', dependsOn: [], status: 'done', files: ['a.md'] },
        { id: 'w2', title: 'Check', memberId: 'r', memberName: 'Reviewer', dependsOn: ['w1'], status: 'pending', files: [] },
      ],
    });
    const view = teamWorkbenchView({ team, run, active: false, pendingApprovals: [] });
    expect(view.tasks.map((t) => [t.id, t.dependsOn, t.status])).toEqual([['w1', [], 'done'], ['w2', ['w1'], 'pending']]);
    expect(view.tasks[0].detail).toBe('Files: a.md');

    const otherTeam = { id: 'team-2', name: 'Other', roundLimit: 2, members: [{ id: 'x', name: 'X', agentId: 'someone-else' }] };
    const views = buildAgentWorkbench({
      role: roleState({ stopReason: 'Stopped by the person.' }), teams: [team, otherTeam],
      teamRuns: { 'team-1': run, 'team-2': teamRun({ teamId: 'team-2' }) }, pendingApprovals: [], activeTeamIds: [],
    }, 'writer');
    expect(views.map((v) => v.id)).toEqual(['role-worker', 'team-team-1']);
    expect(views[0].state).toBe('paused');
    expect(views[1].checkpoints).toEqual(['Round 0: thinking · a']);
  });
});
