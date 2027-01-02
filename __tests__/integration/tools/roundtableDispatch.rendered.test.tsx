/** A finished business roundtable hands its decision to CEO, CFO, marketing and HR agents. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { RoundtableActions } from '../../../src/roundtable/RoundtableActions';
import { TeamRunPanel } from '../../../src/screens/TeamRunPanel';
import { teamForDecision } from '../../../src/teams/fromRoundtable';
import { useTeamStore } from '../../../src/teams/store';

const session = {
  id: 's1', formatId: 'business-team', topic: 'Offer monthly bookkeeping packages?', notes: 'Three clients, 40 an hour.',
  status: 'done', projectId: 'p1',
  turns: [{ role: 'ceo', text: 'Yes. Price a starter package first.' }],
} as any;

const none = () => undefined;

it('opens one role team per roundtable with the decision filled in as its task', () => {
  let target: { teamId: string; task: string } | null = null;
  const actions = render(<RoundtableActions session={session} working={false} listening={false} hasTurns
    onRun={none} onStop={none} onListen={none} onEpisode={none} onLeave={none} onBuild={none} onSaveSummary={none}
    onRerun={none} onArchive={none} onDelete={none} onShare={none} canStartBuilding={() => false}
    onDispatch={() => { target = teamForDecision(session); }} />);
  fireEvent.press(actions.getByTestId('roundtable-dispatch'));
  fireEvent.press(actions.getByTestId('roundtable-dispatch'));

  const teams = useTeamStore.getState().teams;
  expect(teams).toHaveLength(1);
  expect(teams[0]).toMatchObject({ projectId: 'p1' });
  expect(teams[0].members.map((m) => m.name)).toEqual(['CEO', 'CFO', 'COO', 'CTO', 'HR lead', 'Marketing lead', 'Compliance lead', 'Legal counsel', 'Salesperson']);
  expect((teams[0] as unknown as Record<string, unknown>).mode).toBeUndefined();
  expect((teams[0] as unknown as Record<string, unknown>).maxParallel).toBeUndefined();
  expect(teams[0].members.every((m) => (m as unknown as Record<string, unknown>).teamRole === undefined)).toBe(true);
  expect(teams[0].members.every((m) => m.tools.includes('web_search') && m.tools.includes('manage_document'))).toBe(true);

  const panel = render(<TeamRunPanel team={teams[0]} initialTask={target!.task} />);
  const task = panel.getByTestId('team-task').props.value;
  expect(task).toContain('Price a starter package first.');
  expect(task).toContain('Three clients, 40 an hour.');
});

it('offers nothing for an unfinished roundtable', () => {
  expect(teamForDecision({ ...session, status: 'stopped' })).toBeNull();
});

it('gives any working round table format to a team with the same roles', () => {
  const panel = { ...session, id: 's2', formatId: 'panel', topic: 'Plan meals', turns: [{ role: 'mod', text: 'Cook twice a week.' }] };
  const target = teamForDecision(panel)!;
  const team = useTeamStore.getState().teams.find((t) => t.id === target.teamId)!;
  expect(team.members.map((m) => m.name)).toEqual(['Moderator', 'Optimist', 'Skeptic', 'Specialist']);
  expect(target.task).toContain('Cook twice a week.');
});
