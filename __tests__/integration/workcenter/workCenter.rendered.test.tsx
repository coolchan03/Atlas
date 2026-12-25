/**
 * Rendered check for the Work center (H07, H08, H09, H10, H12, H13, H14, H32, E06): one list for ledger,
 * team, role and device work, with controls, approval explanations and revoke, artifacts, capability state,
 * model suitability, offline drafts and the reply pause gate with context budget.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

const NOW = 1_000_000;

function seed() {
  const { makeJob } = require('../../../src/execution/ledgerCore');
  const { useExecutionLedger } = require('../../../src/execution');
  const { useTeamStore } = require('../../../src/teams/store');
  const { useRoleRunState } = require('../../../src/roles/roleStore');
  const { useTasks } = require('../../../src/tasks/taskRegistry');
  const { useToolApprovals } = require('../../../src/services/tools/toolApprovals');
  const { useToolApprovalRequests } = require('../../../src/services/tools/toolApprovalRequests');
  const { useChatStore } = require('../../../src/stores/chatStore');
  const { useArtifacts } = require('../../../src/workcenter/artifacts');
  const { useDraftRecovery, useRetryQueue } = require('../../../src/workcenter/offline');
  const { resumeReply } = require('../../../src/workcenter/replyControl');
  resumeReply('chat-1');
  useToolApprovalRequests.setState({ pending: [{ id: 'p1', tool: 'manage_document', risk: 'write', chatId: 'chat-1', inputSummary: 'write notes.md', allowAlways: true }] });
  const running = makeJob({ id: 'run1', kind: 'goal', title: 'Reconcile March', owner: { agentId: 'accountant' } }, NOW - 5000);
  running.status = 'running';
  running.activity = 'Editing the March report';
  running.updatedAt = NOW - 1000;
  const done = makeJob({ id: 'done1', kind: 'longrun', title: 'Summarise the lease' }, NOW - 8000);
  done.status = 'done';
  useExecutionLedger.setState({ jobs: [running, done], approvals: {}, ready: true });
  const team = {
    id: 'team1', name: 'Books team', roundLimit: 1, checks: [], createdAt: new Date(NOW).toISOString(), updatedAt: new Date(NOW).toISOString(),
    members: [{ id: 'w', name: 'Writer', rolePrompt: 'write', tools: [] }],
  };
  useTeamStore.setState({
    teams: [team],
    runs: { team1: {
      teamId: 'team1', task: 'Check the books', at: new Date(NOW - 2000).toISOString(), status: 'clean', rounds: 1, transcript: [],
      findings: [], openFindings: [], receipts: [], running: false, phase: 'done', modelId: 'm',
      deliverable: { id: 'd1', kind: 'report', title: 'Books report', content: 'Balanced', revision: 1, status: 'verified', verifiedBy: 'reviewer', tests: [{ name: 'Balanced', passed: true }], openFindings: [], artifacts: [], createdAt: new Date(NOW).toISOString() },
      checkpoints: [{ at: new Date(NOW - 1000).toISOString(), phase: 'done', label: 'Round 1: done' }],
    } },
  });
  useRoleRunState.setState({ state: null });
  useTasks.setState({ tasks: [{ id: 't1', type: 'index', title: 'Index files', status: 'queued', stage: 'Waiting for a turn', startedAt: NOW - 3000, updatedAt: NOW - 1000 }] });
  useToolApprovals.setState({ allowedByChat: { 'chat-1': ['run_shell'] }, alwaysAllowed: ['email'], runGranted: {} });
  useChatStore.setState({
    conversations: [{ id: 'chat-1', title: 'Tax work', messages: [{ id: 'm1', role: 'user', content: 'x'.repeat(400) }] }],
    activeConversationId: 'chat-1',
  });
  useArtifacts.setState({ artifacts: [] });
  useDraftRecovery.setState({ drafts: { 'chat-1': { key: 'chat-1', text: 'Unsent note about the invoice', updatedAt: Date.now() - 60_000 } } });
  useRetryQueue.setState({
    safe: [{ id: 'r1', label: 'Read the bank page', decision: 'auto-retry', reason: 'Read-only action can be tried again.', addedAt: NOW }],
    review: [{ id: 'r2', label: 'Send the invoice email', decision: 'manual-retry', reason: 'Atlantis will not repeat it on its own.', addedAt: NOW }],
  });
}

describe('WorkCenterScreen', () => {
  beforeEach(() => {
    installNativeBoundary({ fs: true });
    seed();
  });

  it('shows all work with one status, progress, proof, controls and advanced support panels on demand', () => {
    const { render, fireEvent } = requireRTL();
    const React = require('react');
    const { WorkCenterScreen } = require('../../../src/workcenter/WorkCenterScreen');
    const screen = render(React.createElement(WorkCenterScreen));

    expect(screen.getByTestId('work-center-screen')).toBeTruthy();
    expect(screen.getByTestId('work-item-job-run1')).toBeTruthy();
    expect(screen.getByTestId('work-status-job-run1')).toHaveTextContent('Running');
    expect(screen.getByTestId('work-progress-job-run1-current')).toHaveTextContent('Editing files or documents');
    expect(screen.getByTestId('work-detail-job-run1')).toHaveTextContent('Editing the March report');
    expect(screen.getByTestId('work-action-job-run1-pause')).toBeTruthy();
    expect(screen.getByTestId('work-action-job-run1-stop')).toBeTruthy();

    // A finished job with no verification or artifact is not reported as complete.
    expect(screen.getByTestId('work-status-job-done1')).toHaveTextContent('Done');
    expect(screen.getByTestId('work-completion-status-job-done1')).toHaveTextContent('Not verified');

    expect(screen.getByTestId('work-status-team-team1')).toHaveTextContent('Done');
    expect(screen.getByTestId('work-completion-status-team-team1')).toHaveTextContent('Verified done');
    expect(screen.getByTestId('work-status-task-t1')).toHaveTextContent('Waiting');

    // Task list and approvals stay in front; reply, artifact and diagnostic cards live under Advanced details.
    expect(screen.queryByTestId('reply-control')).toBeNull();
    expect(screen.queryByTestId('artifact-center')).toBeNull();
    expect(screen.queryByTestId('capability-panel')).toBeNull();
    expect(screen.queryByTestId('model-suitability')).toBeNull();
    expect(screen.queryByTestId('offline-panel')).toBeNull();
    expect(screen.getByTestId('work-advanced-toggle').props.accessibilityState.expanded).toBe(false);
    fireEvent.press(screen.getByTestId('work-advanced-toggle'));
    expect(screen.getByTestId('work-advanced-toggle').props.accessibilityState.expanded).toBe(true);
    expect(screen.getByTestId('work-advanced-panel')).toBeTruthy();
    expect(screen.getByTestId('reply-control')).toBeTruthy();
    expect(screen.getByTestId('capability-panel')).toBeTruthy();
    expect(screen.getByTestId('capability-model')).toBeTruthy();
    expect(screen.getByTestId('capability-permissions')).toBeTruthy();
    expect(screen.getByTestId('model-suitability')).toBeTruthy();
    expect(screen.getByTestId('offline-panel')).toBeTruthy();
    expect(screen.getByTestId('draft-0')).toHaveTextContent(/Unsent note about the invoice/);
    expect(screen.getByTestId('retry-safe-0')).toHaveTextContent(/Read the bank page/);
    expect(screen.getByTestId('retry-review-0')).toHaveTextContent(/Send the invoice email/);
  });

  it('refreshes model suitability when the loaded model changes', () => {
    const { render, fireEvent, act } = requireRTL();
    const React = require('react');
    const { useAppStore } = require('../../../src/stores/appStore');
    const { WorkCenterScreen } = require('../../../src/workcenter/WorkCenterScreen');
    const base = { author: 'test', filePath: '/m/a.gguf', fileName: 'a.gguf', downloadedAt: new Date(NOW).toISOString(), engine: 'llama' };
    useAppStore.setState({
      downloadedModels: [
        { ...base, id: 'tiny-a', name: 'SmolLM2-360M', fileSize: 300_000_000, quantization: 'Q4_K_M' },
        { ...base, id: 'small-b', name: 'Qwen2.5-1.5B', fileSize: 1_100_000_000, quantization: 'Q4_K_M' },
      ],
      loadedTextModelId: 'tiny-a',
    });
    const screen = render(React.createElement(WorkCenterScreen));
    fireEvent.press(screen.getByTestId('work-advanced-toggle'));
    expect(screen.getByTestId('suitability-row-tiny-a')).toHaveTextContent(/loaded now/);
    expect(screen.getByTestId('suitability-row-small-b')).not.toHaveTextContent(/loaded now/);
    act(() => { useAppStore.setState({ loadedTextModelId: 'small-b' }); });
    expect(screen.getByTestId('suitability-row-small-b')).toHaveTextContent(/loaded now/);
    expect(screen.getByTestId('suitability-row-tiny-a')).not.toHaveTextContent(/loaded now/);
  });

  it('explains a pending approval and revokes a saved grant', () => {
    const { render, fireEvent } = requireRTL();
    const React = require('react');
    const { WorkCenterScreen } = require('../../../src/workcenter/WorkCenterScreen');
    const { useToolApprovals } = require('../../../src/services/tools/toolApprovals');
    const screen = render(React.createElement(WorkCenterScreen));

    const pending = screen.getByTestId('pending-approval-p1');
    expect(pending).toHaveTextContent(/manage_document/);
    expect(pending).toHaveTextContent(/Changes saved data|Writes files or drafts/);
    expect(pending).toHaveTextContent(/Scope: You choose/);
    expect(screen.getByTestId('grant-always:email')).toBeTruthy();
    expect(screen.getByTestId('grant-chat:chat-1:run_shell')).toHaveTextContent(/Tax work/);

    fireEvent.press(screen.getByTestId('grant-revoke-always:email'));
    expect(useToolApprovals.getState().alwaysAllowed).toEqual([]);
    fireEvent.press(screen.getByTestId('grant-revoke-chat:chat-1:run_shell'));
    expect(useToolApprovals.getState().allowedByChat['chat-1']).toEqual([]);
  });

  it('filters work and stops a device task from the Work center', async () => {
    const { render, fireEvent, act, waitFor } = requireRTL();
    const React = require('react');
    const { WorkCenterScreen } = require('../../../src/workcenter/WorkCenterScreen');
    const { useTasks } = require('../../../src/tasks/taskRegistry');
    const screen = render(React.createElement(WorkCenterScreen));

    fireEvent.press(screen.getByTestId('work-filter-done'));
    expect(screen.queryByTestId('work-item-job-run1')).toBeNull();
    expect(screen.getByTestId('work-item-job-done1')).toBeTruthy();
    expect(screen.getByTestId('work-item-team-team1')).toBeTruthy();
    fireEvent.press(screen.getByTestId('work-filter-all'));

    await act(async () => { fireEvent.press(screen.getByTestId('work-action-task-t1-stop')); await Promise.resolve(); });
    await waitFor(() => expect(useTasks.getState().tasks[0].status).toBe('cancelled'));
    expect(screen.getByTestId('work-status-task-t1')).toHaveTextContent('Stopped');
  });

  it('opens an artifact preview and holds the reply pause gate with its context budget', () => {
    const { render, fireEvent } = requireRTL();
    const React = require('react');
    const { WorkCenterScreen } = require('../../../src/workcenter/WorkCenterScreen');
    const { isReplyPaused } = require('../../../src/workcenter/replyControl');
    const { useAppStore } = require('../../../src/stores/appStore');
    useAppStore.getState().updateSettings({ showGenerationDetails: true });
    const screen = render(React.createElement(WorkCenterScreen));
    fireEvent.press(screen.getByTestId('work-advanced-toggle'));

    expect(screen.getByTestId('artifact-row-0')).toHaveTextContent(/Books report/);
    fireEvent.press(screen.getByTestId('artifact-toggle-0'));
    expect(screen.getByTestId('artifact-detail-0')).toBeTruthy();

    expect(screen.getByTestId('reply-budget')).toHaveTextContent(/of 4096 tokens|tokens used/);
    fireEvent.press(screen.getByTestId('reply-pause'));
    expect(isReplyPaused('chat-1')).toBe(true);
    expect(screen.getByTestId('reply-state')).toHaveTextContent(/Pause requested/);
    fireEvent.press(screen.getByTestId('reply-resume'));
    expect(isReplyPaused('chat-1')).toBe(false);
    useAppStore.getState().updateSettings({ showGenerationDetails: false });
  });
});
