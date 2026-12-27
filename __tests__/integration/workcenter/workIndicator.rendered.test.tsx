/**
 * Persistent Work indicator and task drawer (final candidate audit L33). The indicator is visible from Home and Chat,
 * and offers See result, Open file, Review approval, Stop and Open Work center.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

const NOW = 2_000_000;

function seed() {
  const { makeJob } = require('../../../src/execution/ledgerCore');
  const { useExecutionLedger } = require('../../../src/execution');
  const { useTeamStore } = require('../../../src/teams/store');
  const { useRoleRunState } = require('../../../src/roles/roleStore');
  const { useTasks } = require('../../../src/tasks/taskRegistry');
  const { useToolApprovalRequests } = require('../../../src/services/tools/toolApprovalRequests');

  const running = { ...makeJob({ id: 'run1', kind: 'goal', title: 'Reconcile March', owner: { agentId: 'accountant' } }, NOW - 5000), status: 'running', updatedAt: NOW - 1000 };
  const failed = { ...makeJob({ id: 'fail1', kind: 'goal', title: 'Send invoice email' }, NOW - 5000), status: 'failed', error: 'Mailbox is not connected', updatedAt: NOW - 1000 };
  const done = { ...makeJob({ id: 'done1', kind: 'longrun', title: 'Summarise the lease' }, NOW - 8000), status: 'done', artifact: 'Lease summary.md', updatedAt: NOW - 2000 };
  useExecutionLedger.setState({ jobs: [running, failed, done], approvals: {}, ready: true });
  useTeamStore.setState({ teams: [], runs: {} });
  useRoleRunState.setState({ state: null });
  useTasks.setState({ tasks: [{ id: 't1', type: 'index', title: 'Index files', status: 'queued', stage: 'Waiting', updatedAt: NOW - 1000 }] });
  useToolApprovalRequests.setState({ pending: [{ id: 'p1', tool: 'manage_document', risk: 'write', chatId: 'chat-1', inputSummary: 'write notes.md', allowAlways: true }] });
}

describe('WorkIndicator', () => {
  beforeEach(() => {
    installNativeBoundary({ fs: true });
    seed();
  });

  it('shows compact counts and hides when there is no work', () => {
    const { render } = requireRTL();
    const React = require('react');
    const { WorkIndicator } = require('../../../src/workcenter/WorkIndicator');
    const screen = render(React.createElement(WorkIndicator, { onNavigate: jest.fn(), testID: 'home-work-indicator' }));
    expect(screen.getByTestId('home-work-indicator-summary')).toHaveTextContent(/Running 2/);
    expect(screen.getByTestId('home-work-indicator-summary')).toHaveTextContent(/Needs approval 1/);
    expect(screen.getByTestId('home-work-indicator-summary')).toHaveTextContent(/Failed 1/);
    expect(screen.getByTestId('home-work-indicator-summary')).not.toHaveTextContent(/Results/);

    screen.unmount();
    const { useExecutionLedger } = require('../../../src/execution');
    const { useTasks } = require('../../../src/tasks/taskRegistry');
    const { useToolApprovalRequests } = require('../../../src/services/tools/toolApprovalRequests');
    useExecutionLedger.setState({ jobs: [], approvals: {}, ready: true });
    useTasks.setState({ tasks: [] });
    useToolApprovalRequests.setState({ pending: [] });
    const empty = render(React.createElement(WorkIndicator, { onNavigate: jest.fn(), testID: 'empty-work-indicator' }));
    expect(empty.queryByTestId('empty-work-indicator-bar')).toBeNull();

    const { makeJob } = require('../../../src/execution/ledgerCore');
    const onlyDone = { ...makeJob({ id: 'history-only', kind: 'longrun', title: 'Old result' }, NOW - 5000), status: 'done', artifact: 'old.md', updatedAt: NOW - 1000 };
    useExecutionLedger.setState({ jobs: [onlyDone], approvals: {}, ready: true });
    const history = render(React.createElement(WorkIndicator, { onNavigate: jest.fn(), testID: 'history-work-indicator' }));
    expect(history.queryByTestId('history-work-indicator-bar')).toBeNull();
  });

  it('opens the task drawer and reaches the result and file in two actions', () => {
    const { render, fireEvent } = requireRTL();
    const React = require('react');
    const { WorkIndicator } = require('../../../src/workcenter/WorkIndicator');
    const onNavigate = jest.fn();
    const screen = render(React.createElement(WorkIndicator, { onNavigate, testID: 'chat-work-indicator' }));

    fireEvent.press(screen.getByTestId('chat-work-indicator-bar'));
    expect(screen.getByTestId('chat-work-indicator-drawer')).toBeTruthy();
    expect(screen.getByTestId('chat-work-indicator-pending')).toHaveTextContent(/manage_document/);
    expect(screen.getByTestId('chat-work-indicator-output-job-done1')).toHaveTextContent(/Lease summary.md/);
    fireEvent.press(screen.getByTestId('chat-work-indicator-item-job-done1-open-file'));
    expect(onNavigate).toHaveBeenCalledWith('Artifacts');

    const second = render(React.createElement(WorkIndicator, { onNavigate, testID: 'second-work-indicator' }));
    fireEvent.press(second.getByTestId('second-work-indicator-bar'));
    fireEvent.press(second.getByTestId('second-work-indicator-item-job-done1-see-result'));
    expect(onNavigate).toHaveBeenCalledWith('WorkCenter');

    const third = render(React.createElement(WorkIndicator, { onNavigate, testID: 'third-work-indicator' }));
    fireEvent.press(third.getByTestId('third-work-indicator-bar'));
    fireEvent.press(third.getByTestId('third-work-indicator-pending-open'));
    expect(onNavigate).toHaveBeenCalledWith('Approvals');

    const fourth = render(React.createElement(WorkIndicator, { onNavigate, testID: 'fourth-work-indicator' }));
    fireEvent.press(fourth.getByTestId('fourth-work-indicator-bar'));
    fireEvent.press(fourth.getByTestId('fourth-work-indicator-open-work'));
    expect(onNavigate).toHaveBeenCalledWith('WorkCenter');
  });

  it('stops a device task from the drawer', async () => {
    const { render, fireEvent, act, waitFor } = requireRTL();
    const React = require('react');
    const { WorkIndicator } = require('../../../src/workcenter/WorkIndicator');
    const { useTasks } = require('../../../src/tasks/taskRegistry');
    const screen = render(React.createElement(WorkIndicator, { onNavigate: jest.fn(), testID: 'action-work-indicator' }));
    fireEvent.press(screen.getByTestId('action-work-indicator-bar'));
    const stop = screen.getByTestId('action-work-indicator-item-task-t1-stop');
    await act(async () => { fireEvent.press(stop); await Promise.resolve(); });
    await waitFor(() => expect(useTasks.getState().tasks[0].status).toBe('cancelled'));
  });
});
