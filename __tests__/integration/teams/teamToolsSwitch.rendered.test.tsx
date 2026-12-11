/**
 * The team screen has a switch for letting members use tools that change things or go online. It is off by default, and
 * turning it on is saved on the team. A run's chat then gets those tools approved.
 */
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { TeamDetailScreen } from '../../../src/screens/TeamDetailScreen';
import { useTeamStore } from '../../../src/teams/store';
import { isToolAllowedForChat, allowToolsForChat } from '../../../src/services/tools/toolApprovals';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: { teamId: 'team-1' } }),
}));

const team = {
  id: 'team-1', name: 'Review team', roundLimit: 2, members: [], checks: [],
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
};

beforeEach(() => useTeamStore.setState({ teams: [team as never], runs: {} }));

it('is off by default and saves the choice on the team', () => {
  const screen = render(<TeamDetailScreen />);
  expect(screen.getByTestId('team-tools-switch').props.value).toBe(false);
  fireEvent(screen.getByTestId('team-tools-switch'), 'valueChange', true);
  expect(useTeamStore.getState().teams[0].memberToolsAllowed).toBe(true);
});

it('approves the named tools for a chat so a run does not ask again', () => {
  allowToolsForChat('chat-9', ['send_email']);
  expect(isToolAllowedForChat('chat-9', 'send_email')).toBe(true);
  expect(isToolAllowedForChat('chat-10', 'send_email')).toBe(false);
});
