/**
 * AG03: an existing team can be switched to parallel mode in the team editor. The choice, the worker limit and the
 * chosen reviewer are saved in the team store, and the team can be switched back to review mode.
 */
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { TeamDetailScreen } from '../../../src/screens/TeamDetailScreen';
import { useTeamStore } from '../../../src/teams/store';
import type { Team } from '../../../src/teams/types';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), replace: jest.fn() }),
  useRoute: () => ({ params: { teamId: 'team-1' } }),
}));

const makeTeam = (over: Partial<Team> = {}): Team => ({
  id: 'team-1', name: 'Review team', roundLimit: 2,
  members: [
    { id: 'm1', name: 'Author', rolePrompt: 'Write the draft.', tools: [] },
    { id: 'm2', name: 'Editor', rolePrompt: 'Review the draft.', tools: [] },
  ],
  checks: [], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  ...over,
});

const storedTeam = (): Team => useTeamStore.getState().teams[0];

beforeEach(() => useTeamStore.setState({ teams: [makeTeam()], runs: {} }));

it('switches an existing team to parallel, sets the worker limit and reviewer, and switches back', () => {
  const screen = render(<TeamDetailScreen />);
  // Unset mode behaves as review mode.
  expect(screen.getByTestId('team-mode-review').props.accessibilityState).toEqual({ selected: true });
  expect(screen.queryByTestId('team-max-parallel')).toBeNull();

  fireEvent.press(screen.getByTestId('team-mode-parallel'));
  expect(storedTeam().mode).toBe('parallel');
  expect(screen.getByTestId('team-parallel-help')).toBeTruthy();
  expect(screen.getByTestId('team-parallel-help')).toHaveTextContent(/separate subtasks at the same time/);

  const workers = screen.getByTestId('team-max-parallel');
  expect(workers.props.value).toBe('3');
  fireEvent.changeText(workers, '9');
  expect(storedTeam().maxParallel).toBe(6);
  fireEvent.changeText(screen.getByTestId('team-max-parallel'), '2');
  expect(storedTeam().maxParallel).toBe(2);

  // Before a choice, the last member is the reviewer.
  fireEvent.press(screen.getByTestId('member-role-toggle-m1'));
  expect(storedTeam().members.find((m) => m.id === 'm1')?.teamRole).toBe('reviewer');
  expect(screen.getByTestId('member-role-toggle-m1')).toHaveTextContent('Make worker');

  // Choosing the other member as reviewer makes the first one a worker again.
  fireEvent.press(screen.getByTestId('member-role-toggle-m2'));
  expect(storedTeam().members.find((m) => m.id === 'm2')?.teamRole).toBe('reviewer');
  expect(storedTeam().members.find((m) => m.id === 'm1')?.teamRole).toBe('worker');

  fireEvent.press(screen.getByTestId('team-mode-review'));
  expect(storedTeam().mode).toBe('review');
  expect(screen.queryByTestId('team-max-parallel')).toBeNull();
  expect(screen.getByTestId('team-mode-review').props.accessibilityState).toEqual({ selected: true });
});

it('warns about fewer than two members but still allows parallel mode', () => {
  useTeamStore.setState({
    teams: [makeTeam({ members: [{ id: 'm1', name: 'Solo', rolePrompt: 'Work alone.', tools: [] }] })],
    runs: {},
  });
  const screen = render(<TeamDetailScreen />);
  fireEvent.press(screen.getByTestId('team-mode-parallel'));
  expect(storedTeam().mode).toBe('parallel');
  expect(screen.getByTestId('team-parallel-warning')).toHaveTextContent(/at least two members/);
});
