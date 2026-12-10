/** A role started from the tool registry shows its status on the card under the tool call, and the same status comes back to the model. */
import React from 'react';
import { act, render } from '@testing-library/react-native';
import { executeToolCall } from '../../../src/services/tools/handlers';
import { RoleStatusCard } from '../../../src/roles/RoleStatusCard';
import { useRoleRunState } from '../../../src/roles/roleStore';

beforeEach(() => {
  useRoleRunState.setState({ state: null });
});

test('start a role from the tool, see its status on the card, and stop it', async () => {
  const screen = render(<RoleStatusCard />);
  expect(screen.queryByTestId('role-status')).toBeNull();

  const start = await act(() =>
    executeToolCall({ name: 'start_role', arguments: { role: 'Notes helper', tasks: 'Summarise the notes\nList open questions' } }),
  );
  expect(start.error).toBeUndefined();
  expect(start.content).toMatch(/Role Notes helper: not running\./);

  expect(screen.getByText('Role Notes helper: not running.')).toBeTruthy();
  expect(screen.getByText(/t1 \[failed\] Summarise the notes/)).toBeTruthy();
  expect(screen.getByText(/t2 \[failed\] List open questions/)).toBeTruthy();

  const stop = await act(() => executeToolCall({ name: 'stop_role', arguments: {} }));
  expect(stop.content).toMatch(/stopped/);
  expect(screen.getByText('Why it stopped: Stopped by the person.')).toBeTruthy();
});

test('a role with no tasks is refused and nothing starts', async () => {
  const result = await act(() => executeToolCall({ name: 'start_role', arguments: { tasks: '  ' } }));
  expect(result.error).toMatch(/tasks/);
  expect(useRoleRunState.getState().state).toBeNull();
});
