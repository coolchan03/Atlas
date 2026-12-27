/**
 * Pure checks for the Work center audit items: H07 aggregation and controls, H08 phase progress,
 * H09 approval explanations and grants, H10 capability state, H12 artifacts, H13 model suitability,
 * H14 offline retries and H32 proof-based completion. Also E06 pause gate and context budget.
 */
import { aggregateWorkItems, filterWorkItems, workCounts } from '../../../src/workcenter/aggregate';
import { assessCompletion, completionFromJob } from '../../../src/workcenter/completion';
import { inferJobPhase, phaseFromTeamPhase, phaseReport, progressReport } from '../../../src/workcenter/progress';
import { buildCapabilities, unavailableToolsFor } from '../../../src/workcenter/capabilities';
import { addArtifactToList, artifactKindFor, artifactsFromWorkItems, groupArtifactsByTitle } from '../../../src/workcenter/artifacts';
import { describeDegradation, planRetry, retryVerdict } from '../../../src/workcenter/offline';
import { describeSavedGrants, explainApproval, explainPendingApproval } from '../../../src/workcenter/approvals';
import { describeModelSuitability, suitabilityNotes } from '../../../src/workcenter/modelSuitability';
import { recommendModel } from '../../../src/agents/modelRouting';
import { contextBudget, estimateTokens, isReplyPaused, messageContextBudget, pauseReply, resumeReply, waitWhilePaused } from '../../../src/workcenter/replyControl';
import { makeJob } from '../../../src/execution/ledgerCore';
import type { DurableJob } from '../../../src/execution/types';
import type { RoleRunState } from '../../../src/roles/roleRunner';
import type { Team } from '../../../src/teams/types';
import type { TeamRunRecord } from '../../../src/teams/store';
import type { Task } from '../../../src/tasks/taskRegistry';

const NOW = 1_000_000;

function job(over: Partial<DurableJob> = {}): DurableJob {
  const base = makeJob({ id: 'j1', kind: 'goal', title: 'Reconcile the bank statement', owner: { agentId: 'accountant' } }, NOW - 10_000);
  return { ...base, ...over };
}

const team: Team = {
  id: 't1', name: 'Books team', roundLimit: 2, checks: [], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  members: [{ id: 'w', name: 'Writer', rolePrompt: 'write', tools: [] }, { id: 'r', name: 'Reviewer', rolePrompt: 'review', tools: [] }],
};

function teamRun(over: Partial<TeamRunRecord> = {}): TeamRunRecord {
  return {
    teamId: 't1', task: 'Reconcile March', at: new Date(NOW - 5000).toISOString(), status: 'clean', rounds: 1,
    transcript: [{ id: 'a', round: 1, speakerId: 'w', speakerName: 'Writer', kind: 'draft', text: 'Draft' }],
    findings: [], openFindings: [], receipts: [], running: false, phase: 'done', modelId: 'm',
    deliverable: {
      id: 'd1', kind: 'report', title: 'March reconciliation report', content: 'Balanced', revision: 1, status: 'verified',
      verifiedBy: 'reviewer', tests: [{ name: 'Balances', passed: true }], openFindings: [], artifacts: [],
      createdAt: new Date(NOW).toISOString(),
    },
    checkpoints: [{ at: new Date(NOW - 1000).toISOString(), phase: 'done', label: 'Round 1: done' }],
    ...over,
  };
}

function roleState(over: Partial<RoleRunState> = {}): RoleRunState {
  return {
    profile: { id: 'bookkeeper', name: 'Bookkeeper', limits: { maxMinutes: 30, maxActions: 5, maxSpendCents: 100 }, tools: ['calculator'], mode: 'read-only' },
    goals: { a: 'Check invoices' }, results: {}, queue: { tasks: [{ id: 'a', status: 'pending', attempts: 0, maxAttempts: 3 }] },
    usage: { elapsedMs: 0, actions: 0, spendCents: 0, stopped: false }, running: false, stopReason: null, receipts: [],
    checkpoint: { taskId: 'a', attempt: 0, phase: 'paused', updatedAt: NOW - 5000 }, ...over,
  };
}

function task(over: Partial<Task> = {}): Task {
  return { id: 'task1', type: 'index', title: 'Index documents', status: 'running', stage: 'Reading page 2', startedAt: NOW - 5000, updatedAt: NOW - 1000, ...over };
}

describe('proof-based completion contracts (H32)', () => {
  it('calls work completed only with criteria, actions, artifact, verification and evidence', () => {
    const complete = assessCompletion({
      state: 'done', acceptanceCriteria: ['Reconcile'], executedActions: ['statement_to_csv: saved'], artifact: 'March.csv',
      verification: 'verified', evidence: ['Totals match'],
    });
    expect(complete.status).toBe('completed');
    expect(complete.statusLabel).toBe('Verified done');
    const noProof = assessCompletion({ state: 'done', acceptanceCriteria: ['Reconcile'], executedActions: ['Ran'], artifact: 'March.csv' });
    expect(noProof.status).toBe('unverified');
    expect(noProof.missing.join(' ')).toMatch(/No verification/);
    const simulated = assessCompletion({ state: 'done', simulated: true, acceptanceCriteria: ['x'], executedActions: ['y'], artifact: 'z', verification: 'verified', evidence: ['e'] });
    expect(simulated.status).toBe('unverified');
  });

  it('shows running, blocked and failed work as partial or blocked, never done', () => {
    expect(assessCompletion({ state: 'running', acceptanceCriteria: ['x'] }).status).toBe('partial');
    expect(assessCompletion({ state: 'blocked', blockedReasons: ['Waiting for the PDF'] }).summary).toContain('Waiting for the PDF');
    expect(assessCompletion({ state: 'failed' }).status).toBe('blocked');
    const jobDone = completionFromJob(job({ status: 'done' }));
    expect(jobDone.status).toBe('unverified');
    const jobVerified = completionFromJob(job({
      status: 'done', artifact: 'Report.md', evidence: ['Test passed'], meta: { verified: true },
      steps: [{ id: 's1', title: 'Save report', status: 'done', attempts: 1, tool: 'manage_document', receipt: { stepId: 's1', idempotencyKey: 'k', committedAt: NOW, digest: 'd', summary: 'Saved', ok: true } }],
    }));
    expect(jobVerified.status).toBe('completed');
  });
});

describe('phase-aware progress (H08)', () => {
  it('infers phases from activity and running steps and reports stalled work honestly', () => {
    expect(inferJobPhase(job({ status: 'done' }))).toBe('committed');
    expect(inferJobPhase(job({ status: 'waiting_approval' }))).toBe('waiting');
    expect(inferJobPhase(job({ status: 'running', activity: 'Loading the model' }))).toBe('model_loading');
    expect(inferJobPhase(job({ status: 'running', activity: 'Editing the report' }))).toBe('editing');
    const steps = job({ status: 'running', activity: 'Running tests' });
    expect(inferJobPhase(steps)).toBe('validating');
    const report = progressReport(job({ status: 'running', updatedAt: NOW - 600_000, activity: 'Searching' }), NOW);
    expect(report.phase).toBe('tool_use');
    expect(report.stalled).toBe(true);
    expect(report.stallNote).toMatch(/No change for 10 minutes/);
    expect(report.steps.find((step) => step.id === 'tool_use')?.state).toBe('current');
    expect(report.steps.find((step) => step.id === 'committed')?.state).toBe('pending');
    const fresh = phaseReport({ phase: 'planning', running: true, updatedAt: NOW - 1000 }, NOW);
    expect(fresh.stalled).toBe(false);
    expect(phaseFromTeamPhase('awaiting_permission')).toBe('waiting');
  });
});

describe('unified Work center aggregation (H07)', () => {
  it('lists ledger, team, role and device work with one status, owner, checkpoint and controls', () => {
    const items = aggregateWorkItems({
      jobs: [job({ id: 'run', status: 'running', activity: 'Using web_search', updatedAt: NOW - 1000 }), job({ id: 'wait', status: 'waiting_approval', title: 'Send email' })],
      teams: [team], teamRuns: { t1: teamRun() }, activeTeamIds: [],
      roleState: roleState(), tasks: [task()], now: NOW,
    });
    expect(items.map((item) => item.id).sort()).toEqual(['job-run', 'job-wait', 'role-bookkeeper', 'task-task1', 'team-t1']);
    const run = items.find((item) => item.id === 'job-run')!;
    expect(run).toMatchObject({ status: 'running', owner: 'accountant', ownerAgentId: 'accountant', checkpoint: 'Checkpoint version 0' });
    expect(run.actions.map((a) => a.kind)).toEqual(['pause', 'stop']);
    const wait = items.find((item) => item.id === 'job-wait')!;
    expect(wait.statusLabel).toBe('Waiting for your approval');
    expect(wait.actions.map((a) => a.kind)).toEqual(['stop']);
    const teamItem = items.find((item) => item.id === 'team-t1')!;
    expect(teamItem.status).toBe('done');
    expect(teamItem.completion.status).toBe('completed');
    expect(teamItem.artifact).toBe('March reconciliation report');
    const roleItem = items.find((item) => item.id === 'role-bookkeeper')!;
    expect(roleItem.status).toBe('paused');
    expect(roleItem.actions.map((a) => a.kind)).toEqual(['resume', 'retry']);
    const device = items.find((item) => item.id === 'task-task1')!;
    expect(device.status).toBe('running');
    expect(device.actions.map((a) => a.kind)).toEqual(['stop']);
    expect(device.completion.status).toBe('partial');
    const counts = workCounts(items);
    expect(counts).toMatchObject({ all: 5, active: 3, waiting_approval: 1, done: 1 });
    expect(filterWorkItems(items, 'done').map((item) => item.id)).toContain('team-t1');
  });

  it('treats a saved running team outside this session as interrupted, and a failed team as retryable', () => {
    const interrupted = aggregateWorkItems({ teams: [team], teamRuns: { t1: teamRun({ running: true, phase: 'thinking' }) }, now: NOW })[0];
    expect(interrupted.status).toBe('paused');
    expect(interrupted.statusLabel).toBe('Paused (the app closed)');
    expect(interrupted.actions.map((a) => a.kind)).toEqual(['resume']);
    const failed = aggregateWorkItems({ teams: [team], teamRuns: { t1: teamRun({ status: 'error', error: 'Model offline', deliverable: undefined }) }, now: NOW })[0];
    expect(failed.status).toBe('failed');
    expect(failed.actions.map((a) => a.kind)).toEqual(['retry']);
  });
});

describe('capability and privacy state (H10)', () => {
  it('reports local versus remote model, offline features, platform limits and permission buckets', () => {
    const web = buildCapabilities({
      target: 'web', loadedModel: { name: 'Shelly Mini', kind: 'local' },
      remoteServers: [{ name: 'Home server', connected: false }], toolIds: ['browse_open', 'web_search', 'manage_document', 'run_shell', 'email', 'calculator'],
    });
    expect(web.model.kind).toBe('local');
    expect(web.model.privacy).toMatch(/stay on this device/);
    expect(web.offlineReady).toContain('Chat replies with the loaded local model');
    expect(web.platformOnly).toEqual(expect.arrayContaining(['browse_open', 'run_shell']));
    expect(web.permissions.read).toContain('web_search');
    expect(web.permissions.read).not.toContain('browse_open');
    expect(web.permissions.modify).toContain('manage_document');
    expect(web.permissions.execute).not.toContain('run_shell');
    expect(web.limitations.join(' ')).toMatch(/cannot press buttons or fill forms/i);
    expect(web.connected[0].label).toBe('Home server: not connected');
    const remote = buildCapabilities({ target: 'android', loadedModel: { name: 'GPT Remote', kind: 'remote' } });
    expect(remote.model.privacy).toMatch(/go to the remote server/);
    expect(remote.limitations.join(' ')).toMatch(/Without internet/);
    const none = buildCapabilities({ target: 'windows', loadedModel: null });
    expect(none.model.kind).toBe('none');
    expect(unavailableToolsFor('android')).toContain('run_shell');
  });
});

describe('artifact and output center (H12)', () => {
  it('infers kinds, gives a repeated title a new version and groups versions by title', () => {
    expect(artifactKindFor('March.diff')).toBe('diff');
    expect(artifactKindFor('Test results.log')).toBe('test-log');
    expect(artifactKindFor('Research brief on VAT')).toBe('research');
    expect(artifactKindFor('Balance export.csv')).toBe('export');
    const first = addArtifactToList([], { title: 'Report.md', source: 'Agent job', preview: 'Version one' }, NOW);
    const second = addArtifactToList(first.list, { title: 'report.md', source: 'Team', preview: 'Version two' }, NOW + 1);
    expect(second.artifact.version).toBe(2);
    const groups = groupArtifactsByTitle(second.list);
    expect(groups).toHaveLength(1);
    expect(groups[0].latest.preview).toBe('Version two');
    expect(groups[0].versions).toHaveLength(2);
  });

  it('derives a named output from a finished work item', () => {
    const items = aggregateWorkItems({ teams: [team], teamRuns: { t1: teamRun() }, now: NOW });
    const artifacts = artifactsFromWorkItems(items);
    expect(artifacts).toHaveLength(1);
    expect(artifacts[0]).toMatchObject({ title: 'March reconciliation report', kind: 'document', taskId: 'team-t1' });
    expect(artifacts[0].preview).toMatch(/Verified done/);
  });
});

describe('offline-first recovery (H14)', () => {
  it('never auto-retries a side-effecting action, but retries safe reads', () => {
    expect(retryVerdict({ kind: 'network', sideEffect: false })).toMatchObject({ decision: 'auto-retry' });
    expect(retryVerdict({ kind: 'timeout', sideEffect: true }).decision).toBe('manual-retry');
    expect(retryVerdict({ kind: 'network', sideEffect: true }).reason).toMatch(/will not repeat it on its own/);
    expect(retryVerdict({ kind: 'auth', sideEffect: false }).decision).toBe('do-not-retry');
    const base = { safe: [], review: [] };
    const afterRead = planRetry(base, { kind: 'timeout', sideEffect: false, label: 'Read statement' }, NOW);
    expect(afterRead.safe).toHaveLength(1);
    const afterSend = planRetry(afterRead, { kind: 'network', sideEffect: true, label: 'Send invoice', tool: 'email' }, NOW);
    expect(afterSend.review.map((item) => item.label)).toEqual(['Send invoice']);
    expect(planRetry(afterSend, { kind: 'cancelled', sideEffect: false, label: 'Stopped' }, NOW)).toEqual(afterSend);
    expect(describeDegradation({ online: false, localModelLoaded: true })).toMatch(/Drafts are kept/);
    expect(describeDegradation({ online: false, localModelLoaded: false })).toMatch(/Replies need a connection/);
  });
});

describe('transparent approvals and grants (H09)', () => {
  it('explains the exact target, side effect, data sent, scope and duration', () => {
    const once = explainApproval({ tool: 'run_shell', args: { command: 'dir' }, scope: 'once' });
    expect(once.riskLabel).toBe('Runs code or commands');
    expect(once.dataTransmitted).toMatch(/Runs on this device/);
    expect(once.scope).toBe('This call only, once.');
    const send = explainApproval({ tool: 'email', args: { action: 'send', to: 'client@example.com' }, scope: 'chat' });
    expect(send.resource).toBe('client@example.com');
    expect(send.sideEffect).toMatch(/Sends or submits/);
    expect(send.dataTransmitted).toContain('client@example.com');
    expect(send.revocable).toBe(true);
    expect(send.duration).toMatch(/Stays until you remove it/);
    const web = explainApproval({ tool: 'read_url', args: { url: 'https://example.com/page' }, scope: 'always' });
    expect(web.dataTransmitted).toContain('example.com');
    expect(web.scope).toMatch(/Every chat/);
    const pending = explainPendingApproval({ tool: 'manage_document', inputSummary: 'write notes.md', chatId: 'c1' });
    expect(pending.scope).toMatch(/You choose/);
    const batch = explainPendingApproval({ tool: 'email', items: [{ tool: 'email', inputSummary: 'send to a' }, { tool: 'manage_document' }] });
    expect(batch.resource).toMatch(/2 actions/);
    const grants = describeSavedGrants(
      { allowedByChat: { c1: ['run_shell'] }, alwaysAllowed: ['web_search'], runGranted: { c1: true } },
      { c1: 'Tax work' },
    );
    expect(grants.map((g) => g.id)).toEqual(['always:web_search', 'chat:c1:run_shell', 'run:c1']);
    expect(grants[1].label).toContain('Tax work');
    expect(grants[2].detail).toMatch(/Sending, GitHub changes and token MCP servers still ask/);
  });
});

describe('model and backend suitability (H13)', () => {
  it('shows measured reliability or says it is not measured, with the recommendation limits', () => {
    const stats = [
      { id: 'local-1', name: 'Mini', kind: 'local' as const, available: true, contextTokens: 8192, memoryGb: 2, quantization: 'Q4_K_M', taskQuality: 0.8, toolAccuracy: 0.9, latencyMs: 1500, samples: 5 },
      { id: 'remote-1', name: 'Remote', kind: 'remote' as const, available: true, contextTokens: 32768 },
    ];
    const rows = describeModelSuitability({ models: stats, loadedModelId: 'local-1', quantization: { 'local-1': 'Q4_K_M' }, fileSizeGb: { 'local-1': 3.2 }, target: 'android' });
    expect(rows[0]).toMatchObject({ id: 'local-1', loaded: true, memory: '2 GB memory estimate', context: '8192 tokens', quantization: 'Q4_K_M', recommended: true });
    expect(rows[0].toolReliability).toBe('90% tool success over 5 runs');
    expect(rows[0].platform).toMatch(/Runs on this phone/);
    expect(rows[1].toolReliability).toBe('Not measured yet (estimate)');
    expect(rows[1].notes.join(' ')).toMatch(/Prompts and tool results leave this device/);
    const rec = recommendModel(stats);
    expect(suitabilityNotes(rec).join(' ')).toMatch(/Not measured yet/);
    expect(suitabilityNotes(rec).length).toBeGreaterThan(1);
  });
});

describe('pause gate and context budget (E06)', () => {
  afterEach(() => { resumeReply('c1'); });

  it('waits while paused and resumes the same wait', async () => {
    expect(isReplyPaused('c1')).toBe(false);
    pauseReply('c1');
    expect(isReplyPaused('c1')).toBe(true);
    let done = false;
    const wait = waitWhilePaused('c1').then(() => { done = true; });
    await Promise.resolve();
    expect(done).toBe(false);
    resumeReply('c1');
    await wait;
    expect(done).toBe(true);
    expect(isReplyPaused('c1')).toBe(false);
  });

  it('rejects the wait when the reply is stopped while paused', async () => {
    pauseReply('c2');
    const controller = new AbortController();
    const wait = waitWhilePaused('c2', controller.signal);
    controller.abort();
    await expect(wait).rejects.toThrow(/stopped while it was paused/);
    resumeReply('c2');
  });

  it('shows a plain context budget with an estimate and levels', () => {
    expect(estimateTokens('abcd')).toBe(1);
    const ok = contextBudget(1000, 4096);
    expect(ok.level).toBe('ok');
    expect(ok.label).toContain('about 1000 of 4096 tokens');
    expect(contextBudget(3200, 4096).level).toBe('near');
    const full = contextBudget(3900, 4096);
    expect(full.level).toBe('full');
    expect(full.label).toContain('Context almost full');
    const turn = messageContextBudget({ messages: [{ content: 'a'.repeat(400) }], extraText: 'b'.repeat(400), maxTokens: 4096 });
    expect(turn.usedTokens).toBe(201);
  });
});
