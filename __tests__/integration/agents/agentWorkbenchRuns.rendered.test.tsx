/** AG20: the agent workbench shows the role run and team runs for that agent, with state, evidence and controls. */
import React from 'react';
import { render } from '@testing-library/react-native';
import { AgentWorkbench } from '../../../src/components/AgentWorkbench';
import { useTeamStore, type TeamRunRecord } from '../../../src/teams/store';
import { useRoleRunState } from '../../../src/roles/roleStore';
import { useToolApprovalRequests } from '../../../src/services/tools/toolApprovalRequests';
import { makeRoleProfile } from '../../../src/roles/roleProfile';
import type { RoleRunState } from '../../../src/roles/roleRunner';
import type { Team } from '../../../src/teams/types';

const team: Team = {
  id: 'team-1', name: 'Review team', roundLimit: 2,
  members: [{ id: 'a', name: 'Writer', agentId: 'writer', rolePrompt: 'write', tools: [] }, { id: 'r', name: 'Reviewer', rolePrompt: 'review', tools: [] }],
  checks: [], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
};

const teamRun: TeamRunRecord = {
  teamId: team.id, task: 'Write the report', at: '2026-01-01T00:00:00.000Z', status: 'clean', rounds: 1,
  transcript: [{ id: 't1', round: 0, speakerId: 'a', speakerName: 'Writer', kind: 'draft', text: 'Draft' }],
  findings: [], openFindings: [], running: false, phase: 'done', modelId: 'model-1',
  deliverable: {
    id: 'd1', kind: 'document', title: 'Review team: Write the report', content: 'Final', revision: 1, status: 'verified',
    verifiedBy: 'reviewer', tests: [{ name: 'Banned words', passed: true }], openFindings: [], artifacts: [], createdAt: '2026-01-01T00:00:00.000Z',
  },
  checkpoints: [{ at: '2026-01-01T00:00:00.000Z', phase: 'done', label: 'Round 1: done' }],
};

const roleState = (over: Partial<RoleRunState> = {}): RoleRunState => {
  const made = makeRoleProfile({ id: 'worker', name: 'Worker', limits: { maxMinutes: 30, maxActions: 5, maxSpendCents: 100 }, tools: ['calculator'], mode: 'action' });
  if (!made.ok) throw new Error(made.error);
  return {
    profile: made.profile, goals: { t1: 'Check the numbers' }, results: {}, queue: { tasks: [{ id: 't1', status: 'pending', attempts: 0, maxAttempts: 3 }] },
    usage: { elapsedMs: 0, actions: 0, spendCents: 0, stopped: false }, running: false, stopReason: null, receipts: [], ...over,
  };
};

beforeEach(() => {
  useTeamStore.setState({ teams: [team], runs: { [team.id]: teamRun } });
  useToolApprovalRequests.setState({ pending: [] });
  useRoleRunState.setState({ state: null });
});

test('shows a team run with verified evidence and the role run waiting for permission', () => {
  useToolApprovalRequests.setState({ pending: [{ id: 'a1', tool: 'manage_document', risk: 'write', chatId: 'c1', inputSummary: 'save note', allowAlways: true }] });
  useRoleRunState.setState({ state: roleState({ running: true, checkpoint: { taskId: 't1', attempt: 1, phase: 'awaiting_permission', updatedAt: 1 } }) });
  const screen = render(<AgentWorkbench agentId="writer" onRestore={jest.fn()} />);

  expect(screen.getByTestId('agent-workbench-runs')).toBeTruthy();
  expect(screen.getByTestId('workbench-state-role-worker')).toHaveTextContent('Waiting for your permission');
  expect(screen.getByText(/Waiting for approval: manage_document/)).toBeTruthy();
  expect(screen.getByText(/Goal: Check the numbers/)).toBeTruthy();
  const pause = screen.getByTestId('workbench-pause-role-worker');
  expect(pause).toBeTruthy();
  expect(pause.props.accessibilityRole).toBe('button');
  expect(pause.props.accessibilityLabel).toMatch(/^Pause /);
  expect(pause.props.accessibilityState).toMatchObject({ disabled: false, busy: false });

  expect(screen.getByTestId('workbench-state-team-team-1')).toHaveTextContent('Verified done');
  expect(screen.getByText(/Evidence: Deliverable verified, revision 1, verified by reviewer\./)).toBeTruthy();
  expect(screen.getByText(/Evidence: Passed: Banned words/)).toBeTruthy();
  expect(screen.getByTestId('workbench-retry-team-team-1')).toBeTruthy();
  expect(screen.queryByTestId('workbench-run-team-other')).toBeNull();
});

test('shows a paused role with Resume and Retry controls', () => {
  useRoleRunState.setState({ state: roleState({ stopReason: 'Stopped by the person.', usage: { elapsedMs: 0, actions: 1, spendCents: 0, stopped: true }, checkpoint: { taskId: null, attempt: 0, phase: 'paused', updatedAt: 1 } }) });
  const screen = render(<AgentWorkbench agentId="writer" onRestore={jest.fn()} />);
  expect(screen.getByTestId('workbench-state-role-worker')).toHaveTextContent('Paused');
  expect(screen.getByTestId('workbench-resume-role-worker')).toBeTruthy();
  expect(screen.getByTestId('workbench-retry-role-worker')).toBeTruthy();
  expect(screen.queryByTestId('workbench-pause-role-worker')).toBeNull();
});
