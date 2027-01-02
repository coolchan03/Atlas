/** The team screen shows one way to work (take turns) and offers no parallel controls. */
import React from 'react';
import { render } from '@testing-library/react-native';
import { TeamDetailScreen } from '../../../src/screens/TeamDetailScreen';
import { useTeamStore } from '../../../src/teams/store';
import { TEAM_PRESETS, instantiatePreset } from '../../../src/teams/presets';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: { teamId: 'team-dd' } }),
}));

it('shows take-turns rules, puts the lead first and has no parallel team controls', () => {
  const preset = TEAM_PRESETS.find((p) => p.id === 'code-deep-dive')!;
  let n = 0;
  const team = { ...instantiatePreset(preset, () => `id-${++n}`, '2026-01-01T00:00:00.000Z'), id: 'team-dd' };
  useTeamStore.setState({ teams: [team], runs: {} });
  const screen = render(<TeamDetailScreen />);
  expect(screen.getByTestId('team-take-turns')).toHaveTextContent(/one member at a time/);
  expect(screen.getByTestId('team-take-turns')).toHaveTextContent(/never run in parallel/);
  expect(screen.queryByTestId('team-mode-parallel')).toBeNull();
  expect(screen.queryByTestId('team-mode-review')).toBeNull();
  expect(screen.queryByTestId('team-parallel-help')).toBeNull();
  expect(screen.queryByTestId('team-max-parallel')).toBeNull();
  expect(screen.getByText('Writes first')).toBeTruthy();
  expect(screen.getByDisplayValue('Lead reviewer')).toBeTruthy();
});
