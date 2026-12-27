/**
 * Blueprint C05: Work center items show the responsible agent art and a state picture beside the status text.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { WorkItemCard } from '../../../src/workcenter/WorkItemCard';
import { aggregateWorkItems } from '../../../src/workcenter/aggregate';
import { makeJob } from '../../../src/execution/ledgerCore';

const NOW = 2_000_000;

function runningItem(): any {
  const job = makeJob({ id: 'run1', kind: 'goal', title: 'Reconcile March', owner: { agentId: 'accountant' } }, NOW - 5000);
  job.status = 'running';
  job.activity = 'Checking the ledger';
  job.updatedAt = NOW - 1000;
  return aggregateWorkItems({ jobs: [job], now: NOW })[0];
}

describe('WorkItemCard identity art', () => {
  it('shows the owner agent portrait and a running state picture', () => {
    const item = runningItem();
    const screen = render(<WorkItemCard item={item} busyKey={null} onAction={jest.fn()} />);
    expect(screen.getByTestId('work-owner-job-run1')).toBeTruthy();
    expect(screen.getByTestId('work-owner-art-job-run1-0')).toBeTruthy();
    expect(screen.getByTestId('work-owner-art-job-run1-0-art')).toBeTruthy();
    expect(screen.getByTestId('work-state-art-job-run1')).toBeTruthy();
    expect(screen.getByTestId('work-status-job-run1')).toHaveTextContent('Running');
    expect(screen.getByText('Owner: accountant')).toBeTruthy();
  });

  it('shows up to three team member portraits for a team item', () => {
    const base = runningItem();
    const teamItem = {
      ...base,
      id: 'team1',
      source: 'team',
      status: 'waiting_approval',
      statusLabel: 'Waiting for your approval',
      owner: 'Writer, Coder, Accountant, Shelly',
      ownerAgentId: undefined,
    };
    const screen = render(<WorkItemCard item={teamItem} busyKey={null} onAction={jest.fn()} />);
    expect(screen.getByTestId('work-owner-art-team1-0')).toBeTruthy();
    expect(screen.getByTestId('work-owner-art-team1-1')).toBeTruthy();
    expect(screen.getByTestId('work-owner-art-team1-2')).toBeTruthy();
    expect(screen.queryByTestId('work-owner-art-team1-3')).toBeNull();
    expect(screen.getByText('+1')).toBeTruthy();
    expect(screen.getByTestId('work-status-team1')).toHaveTextContent('Waiting for your approval');
  });

  it('uses a neutral Shelly state picture for a model-owned task', () => {
    const base = runningItem();
    const taskItem = {
      ...base,
      id: 'task1',
      source: 'task',
      status: 'failed',
      statusLabel: 'Failed',
      owner: 'Model: Local small',
      ownerAgentId: undefined,
    };
    const screen = render(<WorkItemCard item={taskItem} busyKey={null} onAction={jest.fn()} />);
    expect(screen.getByTestId('work-owner-fallback-task1')).toBeTruthy();
    expect(screen.getByTestId('work-state-art-task1')).toBeTruthy();
    expect(screen.getByTestId('work-status-task1')).toHaveTextContent('Failed');
  });
});
