/**
 * Reported problems, driven the way they were hit: a typed round count became 10, the round table had no legal seat and no
 * way to change who sits at it, tapping a preset twice made two identical teams, a person could not build their own team,
 * and nothing showed what was running or kept the screen on.
 */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

let mockHold: Promise<void> | null = null;
jest.mock('../../src/roundtable/localModel', () => ({
  roundtableModelInfo: () => ({ mode: 'local', name: 'Test model', id: 'test-model' }),
  roundtableModelNote: () => 'Test model note.',
  createRoundtable: () => ({
    mode: 'local',
    ask: async () => { if (mockHold) await mockHold; return 'One package first.'; },
    useModel: async () => undefined,
    modelUsed: () => 'test-model',
    restore: async () => undefined,
  }),
}));
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), replace: jest.fn() }),
  useRoute: () => ({ params: (globalThis as any).routeParams ?? {} }),
}));

const load = () => {
  installNativeBoundary({ fs: true });
  return { rtl: requireRTL(), React: require('react') };
};

it('takes the number typed, seats legal and your own roles, and shows who is working with the screen held on', async () => {
  const { rtl, React } = load();
  const { RoundtableScreen } = require('../../src/roundtable/RoundtableScreen');
  const { screenAwakeReasons } = require('../../src/atlasTools/runtimePower');
  const view = rtl.render(React.createElement(RoundtableScreen));
  rtl.fireEvent.press(view.getByTestId('roundtable-format-business-team'));

  // Tapping the box and typing replaces the number; it used to add a digit and be cut to the maximum.
  const rounds = view.getByTestId('roundtable-rounds-value');
  rtl.fireEvent(rounds, 'focus');
  rtl.fireEvent.changeText(rounds, '1');
  rtl.fireEvent(rounds, 'blur');
  expect(view.getByTestId('roundtable-rounds-value').props.value).toBe('1');

  expect(view.getByTestId('seat-legal')).toBeTruthy();
  rtl.fireEvent.press(view.getByTestId('seat-hr'));
  expect(view.queryByTestId('seat-hr')).toBeNull();
  rtl.fireEvent.press(view.getByTestId('seat-add'));
  rtl.fireEvent.changeText(view.getByTestId('seat-own-name'), 'Landlord');
  rtl.fireEvent.press(view.getByTestId('seat-own-add'));
  expect(view.getAllByText('Landlord').length).toBeGreaterThan(0);

  let release: () => void = () => undefined;
  mockHold = new Promise<void>((r) => { release = r; });
  rtl.fireEvent.changeText(view.getByTestId('roundtable-topic'), 'Should we offer monthly packages?');
  rtl.fireEvent.press(view.getByTestId('roundtable-start'));
  await rtl.waitFor(() => expect(view.getByTestId('roundtable-running-title')).toHaveTextContent(/CEO is writing/), { timeout: 8000 });
  expect(view.getByTestId('roundtable-running-person-ceo').props.accessibilityState).toEqual({ selected: true });
  expect(screenAwakeReasons()).toContain('roundtable');

  await rtl.act(async () => { release(); mockHold = null; });
  await rtl.waitFor(() => expect(view.queryByTestId('roundtable-running')).toBeNull(), { timeout: 8000 });
  expect(screenAwakeReasons()).not.toContain('roundtable');
  expect(view.getAllByText('Landlord').length).toBeGreaterThan(0);
  expect(view.queryByText('HR lead')).toBeNull();
}, 30000);

it('asks before making a twin team, and lets a person build their own', () => {
  const { rtl, React } = load();
  const { Alert } = require('react-native');
  const asked = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const { TeamsScreen } = require('../../src/screens/TeamsScreen');
  const { TeamDetailScreen } = require('../../src/screens/TeamDetailScreen');
  const { useTeamStore } = require('../../src/teams/store');

  const list = rtl.render(React.createElement(TeamsScreen));
  rtl.fireEvent.press(list.getByTestId('preset-writer-editor'));
  rtl.fireEvent.press(list.getByTestId('preset-writer-editor'));
  expect(useTeamStore.getState().teams).toHaveLength(1);
  expect(asked).toHaveBeenCalledWith('You already have "Writer and editor"', expect.any(String), expect.any(Array));
  rtl.act(() => { (asked.mock.calls[0][2] as any[]).find((b) => b.text === 'Make another').onPress(); });
  expect(useTeamStore.getState().teams.map((t: any) => t.name)).toEqual(['Writer and editor', 'Writer and editor 2']);

  rtl.fireEvent.press(list.getByTestId('team-new-blank'));
  const mine = useTeamStore.getState().teams[2];
  expect(mine).toMatchObject({ name: 'My team', members: [] });
  list.unmount();

  (globalThis as any).routeParams = { teamId: mine.id };
  const edit = rtl.render(React.createElement(TeamDetailScreen));
  expect(edit.getByTestId('team-needs-members')).toBeTruthy();
  rtl.fireEvent.press(edit.getByTestId('team-add-member'));
  rtl.fireEvent.press(edit.getByTestId('team-add-role-legal'));
  rtl.fireEvent.changeText(edit.getByTestId('team-own-name'), 'Landlord');
  rtl.fireEvent.press(edit.getByTestId('team-own-add'));
  const names = () => useTeamStore.getState().teams[2].members.map((m: any) => m.name);
  expect(names()).toEqual(['Legal Counsel', 'Landlord']);
  expect(edit.queryByTestId('team-needs-members')).toBeNull();

  const second = useTeamStore.getState().teams[2].members[1].id;
  rtl.fireEvent.press(edit.getByTestId(`member-up-${second}`));
  expect(names()).toEqual(['Landlord', 'Legal Counsel']);
  asked.mockClear();
  rtl.fireEvent.press(edit.getByTestId(`member-remove-${second}`));
  rtl.act(() => { (asked.mock.calls[0][2] as any[]).find((b) => b.text === 'Remove').onPress(); });
  expect(names()).toEqual(['Legal Counsel']);
}, 30000);

it('a team check list keeps the spaces in what is typed', () => {
  const { rtl, React } = load();
  const { TeamDetailScreen } = require('../../src/screens/TeamDetailScreen');
  const { useTeamStore } = require('../../src/teams/store');
  const team = useTeamStore.getState().createFromPreset('writer-editor');
  const check = team.checks.find((c: any) => c.kind === 'banned') ?? team.checks.find((c: any) => c.kind === 'outline' || c.kind === 'documents');
  (globalThis as any).routeParams = { teamId: team.id };
  const view = rtl.render(React.createElement(TeamDetailScreen));
  rtl.fireEvent.changeText(view.getByTestId(`check-items-${check.id}`), 'red tape, ');
  expect(view.getByTestId(`check-items-${check.id}`).props.value).toBe('red tape, ');
  const saved = useTeamStore.getState().teams.find((t: any) => t.id === team.id).checks.find((c: any) => c.id === check.id);
  expect(saved.words ?? saved.items ?? saved.required).toEqual(['red tape']);
}, 30000);
