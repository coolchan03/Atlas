/** CodingParityPanel renders worktrees, parallel runs, review, CI and security state and wires actions. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { CodingParityPanel } from '../../../src/components/coding/CodingParityPanel';
import type { ParallelRunSnapshot } from '../../../src/coding/parity/parallelCoding';

const run: ParallelRunSnapshot = {
  id: 'run-1', status: 'running', targetBranch: 'main', maxConcurrent: 2,
  runs: [
    { job: { id: 'job-1', title: 'Add login' }, status: 'running', attempts: 2, branch: 'atlas/feat/add-login-job-1', worktreePath: '/repo/wt/job-1', changedFiles: ['a.ts'] },
    { job: { id: 'job-2', title: 'Fix crash' }, status: 'queued', attempts: 0, changedFiles: [] },
  ],
  events: [],
};

const baseProps = {
  worktrees: [
    { path: '/repo', head: 'aaa', branch: 'main', detached: false, bare: false, isMain: true },
    { path: '/repo/.atlas/worktrees/add-login', head: 'bbb', branch: 'atlas/feat/add-login-job-1', detached: false, bare: false, isMain: false },
  ],
  run,
  review: {
    target: { provider: 'github' as const, host: 'github.com', projectPath: 'acme/app', number: 12, webUrl: 'https://github.com/acme/app/pull/12' },
    title: 'Add login', files: [], summary: 'Review: Add login\nRisk: low.', checklist: ['Tests changed: tests/a.test.ts'], risk: 'low' as const, truncated: false,
  },
  ciRuns: [{ id: '55', provider: 'github' as const, status: 'completed', conclusion: 'success', ref: 'main' }],
  security: {
    passed: false, findings: [{ id: 'f1', category: 'secret' as const, severity: 'high' as const, rule: 'github-token', path: 'src/a.ts', line: 3, message: 'A GitHub token is present.' }],
    counts: { critical: 0, high: 1, medium: 0, low: 0 }, blockedReasons: ['1 blocking code finding (1 high or critical).'], summary: 'Security check blocked the merge.',
  },
};

it('shows all coding parity sections and wires refresh, remove and stop all', () => {
  const onRefresh = jest.fn();
  const onStopAll = jest.fn();
  const onRemoveWorktree = jest.fn();
  const view = render(<CodingParityPanel {...baseProps} onRefresh={onRefresh} onStopAll={onStopAll} onRemoveWorktree={onRemoveWorktree} />);
  expect(view.getByTestId('coding-parity-panel')).toBeTruthy();
  expect(view.getByText('Worktrees')).toBeTruthy();
  expect(view.getByTestId('coding-parity-worktree-0')).toHaveTextContent(/main/);
  expect(view.getByTestId('coding-parity-worktree-1')).toHaveTextContent(/atlas\/feat\/add-login-job-1/);
  expect(view.getByTestId('coding-parity-run-summary')).toHaveTextContent('running · 2 active of 2 agents · target main');
  expect(view.getByTestId('coding-parity-run-job-1')).toHaveTextContent(/attempt 2/);
  expect(view.getByTestId('coding-parity-review')).toHaveTextContent(/GitHub acme\/app#12/);
  expect(view.getByTestId('coding-parity-ci-55')).toHaveTextContent(/github 55: completed \(success\)/);
  expect(view.getByTestId('coding-parity-security')).toHaveTextContent(/blocked the merge/);
  expect(view.getByTestId('coding-parity-security')).toHaveTextContent(/HIGH github-token at src\/a.ts:3/);
  expect(view.getByTestId('coding-parity-stop-all').props.accessibilityState.disabled).toBe(false);

  fireEvent.press(view.getByTestId('coding-parity-refresh'));
  fireEvent.press(view.getByTestId('coding-parity-stop-all'));
  expect(onRefresh).toHaveBeenCalledTimes(1);
  expect(onStopAll).toHaveBeenCalledTimes(1);
  expect(view.queryByTestId('coding-parity-remove-worktree-0')).toBeNull();
  fireEvent.press(view.getByTestId('coding-parity-remove-worktree-1'));
  expect(onRemoveWorktree).toHaveBeenCalledWith('/repo/.atlas/worktrees/add-login');
});

it('shows empty states, error, busy state and disables stop when nothing is running', () => {
  const idle: ParallelRunSnapshot = { ...run, status: 'completed', runs: run.runs.map((item) => ({ ...item, status: 'merged' })) };
  const view = render(<CodingParityPanel worktrees={[]} run={idle} security={{ ...baseProps.security, passed: true, findings: [], blockedReasons: [], summary: 'Security check passed.' }} error="Could not list worktrees." busy onStopAll={() => undefined} />);
  expect(view.getByTestId('coding-parity-error')).toHaveTextContent('Could not list worktrees.');
  expect(view.getByTestId('coding-parity-error').props.accessibilityRole).toBe('alert');
  expect(view.getByTestId('coding-parity-busy')).toBeTruthy();
  expect(view.getByTestId('coding-parity-worktrees-empty')).toHaveTextContent('No worktrees yet.');
  expect(view.getByTestId('coding-parity-review-empty')).toBeTruthy();
  expect(view.getByTestId('coding-parity-ci-empty')).toBeTruthy();
  expect(view.getByTestId('coding-parity-security')).toHaveTextContent(/Security check passed/);
  expect(view.getByTestId('coding-parity-stop-all').props.accessibilityState.disabled).toBe(true);

  const empty = render(<CodingParityPanel worktrees={[]} />);
  expect(empty.getByTestId('coding-parity-runs-empty')).toBeTruthy();
  expect(empty.getByTestId('coding-parity-security-empty')).toBeTruthy();
});
