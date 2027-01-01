import React from 'react';
import { Alert } from 'react-native';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { TeamsScreen } from '../../src/screens/TeamsScreen';
import { TeamDetailScreen } from '../../src/screens/TeamDetailScreen';
import { useTeamStore } from '../../src/teams/store';
import { useAgentStore } from '../../src/stores/agentStore';
import type { Team } from '../../src/teams/types';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
let mockParams: Record<string, unknown> = {};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, replace: jest.fn(), goBack: mockGoBack }),
  useRoute: () => ({ params: mockParams }),
}));

const makeTeam = (over: Partial<Team> = {}): Team => ({
  id: 'team-1',
  name: 'Review team',
  roundLimit: 2,
  members: [
    { id: 'm1', name: 'Author', rolePrompt: 'Write the draft.', tools: [] },
    { id: 'm2', name: 'Editor', rolePrompt: 'Review the draft.', tools: [] },
  ],
  checks: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...over,
});

beforeEach(() => {
  useTeamStore.setState({ teams: [], runs: {} });
  mockNavigate.mockClear();
  mockGoBack.mockClear();
  mockParams = {};
});

it('shows a header with a back button and creates a team from the Writer and editor preset', () => {
  const page = render(<TeamsScreen />);
  expect(page.getByText('Teams')).toBeTruthy();
  fireEvent.press(page.getByLabelText('Back'));
  expect(mockGoBack).toHaveBeenCalled();

  fireEvent.press(page.getByTestId('preset-writer-editor'));

  const [team] = useTeamStore.getState().teams;
  expect(team).toBeDefined();
  expect(team.name).toBe('Writer and editor');
  expect(team.roundLimit).toBe(3);
  expect(team.members.map((m) => m.name)).toEqual(['Writer', 'Editor']);
  expect(page.getByTestId(`team-${team.id}`)).toBeTruthy();
  expect(mockNavigate).toHaveBeenCalledWith('TeamDetail', { teamId: team.id });
});

it('uses the chosen agent from "Use in team" by creating a two-member team that includes it', async () => {
  const agent = useAgentStore.getState().agents[0];
  expect(agent).toBeTruthy();
  mockParams = { agentId: agent.id };
  render(<TeamsScreen />);

  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('TeamDetail', { teamId: expect.any(String) }));
  const teams = useTeamStore.getState().teams;
  expect(teams).toHaveLength(1);
  expect(teams[0].members[0]).toMatchObject({ agentId: agent.id, name: agent.name });
  expect(teams[0].members).toHaveLength(2);
});

it('opens an existing team that already has the chosen agent instead of making a copy', async () => {
  const agent = useAgentStore.getState().agents[0];
  const existing = makeTeam({
    id: 'team-with-agent',
    members: [
      { id: 'm1', name: agent.name, agentId: agent.id, rolePrompt: 'Work.', tools: [] },
      { id: 'm2', name: 'Editor', rolePrompt: 'Review.', tools: [] },
    ],
  });
  useTeamStore.setState({ teams: [existing], runs: {} });
  mockParams = { agentId: agent.id };
  render(<TeamsScreen />);

  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('TeamDetail', { teamId: 'team-with-agent' }));
  expect(useTeamStore.getState().teams).toHaveLength(1);
});

it('shows a header and asks before deleting a team', () => {
  useTeamStore.setState({ teams: [makeTeam()], runs: {} });
  mockParams = { teamId: 'team-1' };
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const screen = render(<TeamDetailScreen />);

  expect(screen.getByText('Review team')).toBeTruthy();
  fireEvent.press(screen.getByTestId('team-delete'));
  expect(alert).toHaveBeenCalledWith('Delete this team?', expect.stringContaining('Review team'), expect.any(Array));
  expect(useTeamStore.getState().teams).toHaveLength(1);

  const buttons = alert.mock.calls[0][2] as Array<{ text?: string; style?: string; onPress?: () => void }>;
  const cancel = buttons.find((button) => button.text === 'Cancel');
  expect(cancel).toBeTruthy();
  expect(cancel?.style).toBe('cancel');
  // Cancel keeps the team and stays on the screen.
  expect(useTeamStore.getState().teams).toHaveLength(1);
  expect(mockGoBack).not.toHaveBeenCalled();
  buttons.find((button) => button.text === 'Delete')?.onPress?.();
  expect(useTeamStore.getState().teams).toHaveLength(0);
  expect(mockGoBack).toHaveBeenCalled();
  alert.mockRestore();
});

it('gives team cards, presets and team detail controls button roles and labels', () => {
  const team = makeTeam({ checks: [{ id: 'c1', kind: 'phrase', name: 'Phrase: please', phrase: 'please' }] });
  useTeamStore.setState({ teams: [team], runs: {} });
  const list = render(<TeamsScreen />);
  expect(list.getByTestId('team-team-1').props.accessibilityRole).toBe('button');
  expect(list.getByTestId('team-team-1').props.accessibilityLabel).toContain('Review team');
  expect(list.getByTestId('preset-writer-editor').props.accessibilityRole).toBe('button');
  expect(list.getByTestId('team-chat-team-1').props.accessibilityLabel).toBe('Chat with Review team');

  mockParams = { teamId: 'team-1' };
  const detail = render(<TeamDetailScreen />);
  expect(detail.getByTestId('project-none').props.accessibilityRole).toBe('button');
  expect(detail.getByTestId('project-none').props.accessibilityState).toEqual({ selected: true });
  expect(detail.getByTestId('check-add').props.accessibilityRole).toBe('button');
  expect(detail.getByTestId('check-remove-c1').props.accessibilityRole).toBe('button');
  expect(detail.getByTestId('team-clone').props.accessibilityRole).toBe('button');
  expect(detail.getByTestId('team-delete').props.accessibilityRole).toBe('button');
});
