/** AG06 and AG20: the team run panel shows the canonical deliverable, budget, checkpoints, tasks and resume/stop state. */
import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { TeamRunPanel } from '../../../src/screens/TeamRunPanel';
import { useTeamStore, type TeamRunRecord } from '../../../src/teams/store';
import type { Team } from '../../../src/teams/types';

const team: Team = {
  id: 'team-p', name: 'Parallel team', roundLimit: 1, mode: 'parallel',
  members: [
    { id: 'w1', name: 'Writer', agentId: 'writer', rolePrompt: 'write', tools: [], teamRole: 'worker' },
    { id: 'w2', name: 'Researcher', rolePrompt: 'research', tools: [], teamRole: 'worker' },
    { id: 'r', name: 'Reviewer', rolePrompt: 'review', tools: [], teamRole: 'reviewer' },
  ],
  checks: [], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
};

const record = (over: Partial<TeamRunRecord> = {}): TeamRunRecord => ({
  teamId: team.id, task: 'Write a report', at: '2026-01-01T00:00:00.000Z', status: 'clean', rounds: 1,
  transcript: [{ id: 't1', round: 1, speakerId: 'w1', speakerName: 'Writer', kind: 'workstream', text: 'Wrote the draft.' }],
  findings: [], openFindings: [], receipts: [{ id: 'r1', key: 'm:1:calculator:a', memberId: 'w1', tool: 'calculator', argsHash: 'a', risk: 'read', status: 'ok', at: '2026-01-01T00:00:00.000Z', resultPreview: '4' }],
  deliverable: {
    id: 'd1', kind: 'diff', title: 'Parallel team: Write a report', content: '## note.md\n\nFinal note', revision: 2, status: 'verified',
    verifiedBy: 'reviewer', tests: [{ name: 'Banned words', passed: true }, { name: 'Unit test', passed: false, detail: 'one failed' }],
    openFindings: [], artifacts: [{ path: 'note.md', content: 'Final note', from: 'r' }], createdAt: '2026-01-01T00:00:00.000Z',
  },
  workstreams: [
    { id: 'w1', title: 'Draft', memberId: 'w1', memberName: 'Writer', dependsOn: [], status: 'done', report: 'Wrote it.', files: ['note.md'] },
  ],
  checkpoints: [{ at: '2026-01-01T00:00:00.000Z', phase: 'thinking', label: 'Round 1: thinking · w1' }],
  running: false, phase: 'done', modelId: 'model-x',
  ...over,
});

beforeEach(() => useTeamStore.setState({ teams: [team], runs: {} }));

test('shows the verified deliverable, budget, checkpoint, workstreams and transcript', () => {
  useTeamStore.setState({ runs: { [team.id]: record() } });
  const screen = render(<TeamRunPanel team={team} />);
  expect(screen.getByTestId('team-deliverable')).toBeTruthy();
  expect(screen.getByTestId('team-deliverable-status')).toHaveTextContent(/Verified · revision 2 · by the reviewer · diff/);
  expect(screen.getByText(/Passed: Banned words/)).toBeTruthy();
  expect(screen.getByText(/Failed: Unit test - one failed/)).toBeTruthy();
  expect(screen.getByText(/Final note/)).toBeTruthy();
  expect(screen.getByTestId('team-budget')).toHaveTextContent(/1 of 1 round used/);
  expect(screen.getByTestId('team-checkpoints')).toBeTruthy();
  expect(screen.getByTestId('team-workstreams')).toBeTruthy();
  expect(screen.getByTestId('transcript-t1')).toBeTruthy();
  expect(screen.getByTestId('team-phase')).toHaveTextContent(/Done/);
});

test('shows an interrupted run as paused with a Resume button and an open point', () => {
  useTeamStore.setState({ runs: { [team.id]: record({ running: true, phase: 'thinking', status: 'open', deliverable: undefined, openFindings: [{ id: 'f1', passage: 'note.md', issue: 'Needs review.', source: 'model', status: 'open', round: 1 }], findings: [{ id: 'f1', passage: 'note.md', issue: 'Needs review.', source: 'model', status: 'open', round: 1 }] }) } });
  const screen = render(<TeamRunPanel team={team} />);
  expect(screen.getByText(/The app closed before this run finished/)).toBeTruthy();
  expect(screen.getByTestId('team-resume')).toBeTruthy();
  expect(screen.getByTestId('team-phase')).toHaveTextContent(/Paused \(interrupted\)/);
  expect(screen.getByTestId('open-finding-f1')).toBeTruthy();
  expect(screen.queryByTestId('team-stop')).toBeNull();
});

test('shows honest reviewed, unverified and draft labels and artifact file handles', () => {
  const base = record().deliverable!;
  const exportRecord = {
    id: 'artifact-export-team-p-r1', workspaceRoot: '/docs/team-workspaces/team-p', exportRoot: '/docs/team-workspaces/team-p/.atlasexports/x',
    exportedAt: '2026-01-01T00:00:00.000Z', handles: [],
  };
  useTeamStore.setState({ runs: { [team.id]: record({ deliverable: { ...base, status: 'unverified', verifiedBy: 'none',
    artifacts: [{ path: 'note.md', content: 'Final note', fileHandle: { workspaceRoot: '/docs/team-workspaces/team-p', relativePath: 'note.md', absolutePath: '/docs/team-workspaces/team-p/note.md', checksum: 'fnv1a-1', bytes: 10, exportedAt: '2026-01-01T00:00:00.000Z', replaced: false } }],
    artifactExport: exportRecord } }) } });
  const screen = render(<TeamRunPanel team={team} />);
  expect(screen.getByTestId('team-deliverable-status')).toHaveTextContent(/Unverified · revision 2 · not verified · diff/);
  expect(screen.getByTestId('team-artifact-note.md')).toHaveTextContent(/saved at \/docs\/team-workspaces\/team-p\/note.md · fnv1a-1/);
  expect(screen.getByTestId('team-artifact-diff')).toBeTruthy();
  expect(screen.getByTestId('team-artifact-rollback')).toBeTruthy();
});

test('asks before rolling back the files a run exported', () => {
  const base = record().deliverable!;
  const exportRecord = {
    id: 'artifact-export-team-p-r1', workspaceRoot: '/docs/team-workspaces/team-p', exportRoot: '/docs/team-workspaces/team-p/.atlasexports/x',
    exportedAt: '2026-01-01T00:00:00.000Z', handles: [],
  };
  useTeamStore.setState({ runs: { [team.id]: record({ deliverable: { ...base, artifactExport: exportRecord } }) } });
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const screen = render(<TeamRunPanel team={team} />);
  fireEvent.press(screen.getByTestId('team-artifact-rollback'));
  expect(alert).toHaveBeenCalledWith('Roll back team files?', expect.stringContaining('restores'), expect.any(Array));
  alert.mockRestore();
});
