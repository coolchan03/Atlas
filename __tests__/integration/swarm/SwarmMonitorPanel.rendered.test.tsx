/** Swarm monitor panel: starts, pauses, resumes, stops and saves a checkpoint with accessible live state. */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SwarmMonitorPanel } from '../../../src/components/swarm/SwarmMonitorPanel';
import { SwarmRuntime } from '../../../src/swarm/swarmRuntime';

it('shows task, worker, budget and checkpoint state, and runs a task to completion', async () => {
  const runtime = new SwarmRuntime({
    runId: 'ui-1', tasks: [{ id: 'one', title: 'One task' }],
    defaultAgent: { id: 'lead', name: 'Lead', prompt: 'Lead' },
  }, { execute: async () => ({ output: 'ok', usage: { tokens: 3 } }) });
  const view = render(<SwarmMonitorPanel runtime={runtime} />);
  expect(view.getByTestId('swarm-status')).toHaveTextContent('Status: Idle');
  expect(view.getByTestId('swarm-task-one')).toBeTruthy();
  expect(view.getByTestId('swarm-worker-worker-1')).toBeTruthy();
  expect(view.getByTestId('swarm-progress')).toHaveTextContent('Progress: 0/1 tasks finished (0%)');
  expect(view.getByTestId('swarm-budget')).toHaveTextContent(/0\/1000000 tokens/);
  expect(view.getByTestId('swarm-checkpoint-status')).toHaveTextContent('No checkpoint saved yet.');
  expect(view.getByTestId('swarm-start').props.accessibilityRole).toBe('button');
  fireEvent.press(view.getByTestId('swarm-start'));
  await waitFor(() => expect(view.getByTestId('swarm-status')).toHaveTextContent('Status: Done'));
  expect(view.getByTestId('swarm-task-status-one')).toHaveTextContent('done');
  expect(view.getByTestId('swarm-progress')).toHaveTextContent('Progress: 1/1 tasks finished (100%)');
  expect(view.getByTestId('swarm-budget')).toHaveTextContent(/3\/1000000 tokens/);
  fireEvent.press(view.getByTestId('swarm-checkpoint'));
  await waitFor(() => expect(view.getByTestId('swarm-checkpoint-status')).toHaveTextContent(/Checkpoint saved at/));
});

it('pauses, resumes and stops all from the panel', async () => {
  let release: () => void = () => undefined;
  let aborted = false;
  const runtime = new SwarmRuntime({
    runId: 'ui-2', tasks: [{ id: 'hold', title: 'Hold task' }],
    defaultAgent: { id: 'lead', name: 'Lead', prompt: 'Lead' },
  }, {
    execute: async (task, ctx) => {
      ctx.signal.addEventListener('abort', () => { aborted = true; });
      await new Promise<void>((resolve) => { release = resolve; });
      return { output: 'ok' };
    },
  });
  const view = render(<SwarmMonitorPanel runtime={runtime} />);
  fireEvent.press(view.getByTestId('swarm-start'));
  await waitFor(() => expect(view.getByTestId('swarm-status')).toHaveTextContent('Status: Running'));
  expect(view.getByTestId('swarm-pause').props.accessibilityState).toMatchObject({ disabled: false });
  fireEvent.press(view.getByTestId('swarm-pause'));
  await waitFor(() => expect(view.getByTestId('swarm-status')).toHaveTextContent('Status: Paused'));
  fireEvent.press(view.getByTestId('swarm-resume'));
  await waitFor(() => expect(view.getByTestId('swarm-status')).toHaveTextContent('Status: Running'));
  fireEvent.press(view.getByTestId('swarm-stop'));
  await waitFor(() => expect(view.getByTestId('swarm-status')).toHaveTextContent('Status: Stopped'));
  expect(aborted).toBe(true);
  expect(view.getByTestId('swarm-task-status-hold')).toHaveTextContent('cancelled');
  release();
  await waitFor(() => expect(view.getByTestId('swarm-worker-worker-1')).toHaveTextContent(/idle/));
});
