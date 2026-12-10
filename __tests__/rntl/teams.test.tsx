import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { TeamsScreen } from '../../src/screens/TeamsScreen';
import { useTeamStore } from '../../src/teams/store';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, replace: jest.fn(), goBack: jest.fn() }),
}));

it('the Teams screen creates a team from the Writer and editor preset and opens it', () => {
  useTeamStore.setState({ teams: [], runs: {} });
  mockNavigate.mockClear();
  const page = render(<TeamsScreen />);

  fireEvent.press(page.getByTestId('preset-writer-editor'));

  const [team] = useTeamStore.getState().teams;
  expect(team).toBeDefined();
  expect(team.name).toBe('Writer and editor');
  expect(team.roundLimit).toBe(3);
  expect(team.members.map((m) => m.name)).toEqual(['Writer', 'Editor']);
  expect(page.getByTestId(`team-${team.id}`)).toBeTruthy();
  expect(mockNavigate).toHaveBeenCalledWith('TeamDetail', { teamId: team.id });
});
