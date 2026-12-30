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
  expect(teams[0]).toMatchObject({ mode: 'parallel', projectId: 'p1' });
  expect(teams[0].members.map((m) => [m.name, m.teamRole])).toEqual([['CFO', 'worker'], ['Marketing', 'worker'], ['HR', 'worker'], ['CEO', 'reviewer']]);

  const panel = render(<TeamRunPanel team={teams[0]} initialTask={target!.task} />);
  const task = panel.getByTestId('team-task').props.value;
  expect(task).toContain('Price a starter package first.');
  expect(task).toContain('Three clients, 40 an hour.');
});

it('offers nothing for an unfinished roundtable', () => {
  expect(teamForDecision({ ...session, status: 'stopped' })).toBeNull();
});
