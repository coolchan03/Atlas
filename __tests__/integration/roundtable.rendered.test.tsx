/** Roundtable: roles take turns and the person joins in where the format asks. Fakes only the AI. */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

let mockHold: Promise<void> | null = null;
let mockSeenPrompts: string[] = [];
jest.mock('../../src/roundtable/localModel', () => ({
  roundtableModelInfo: () => ({ mode: 'local', name: 'Test model', id: 'test-model' }),
  roundtableModelNote: () => 'Test model note.',
  createRoundtable: () => ({
    mode: 'local',
    ask: (system: string, user: string) => require('../../src/services/llm').llmService.generateResponse([{content:system},{content:user}]),
    useModel: async () => undefined, modelUsed: () => 'test-model', restore: async () => undefined,
  }),
}));
jest.mock('../../src/services/llmJobQueue', () => ({ runBackgroundJob: (fn: () => Promise<unknown>) => fn() }));
jest.mock('../../src/services/llm', () => ({
  llmService: {
    getPerformanceSettings: () => ({ contextLength: 4096 }),
    getPerformanceStats: () => ({ lastTokensPerSecond: 0, lastTimeToFirstToken: 0, lastTokenCount: 0 }),
    generateResponse: async (msgs: { content: string }[]) => {
      const system = msgs[0].content; const user = msgs[1].content;
      mockSeenPrompts.push(`${system}\n${user}`);
      if (mockHold) await mockHold;
      if (/You are Judge/.test(system)) return 'Verdict: Pro. The cost argument was better supported.';
      if (/You are Pro/.test(system)) {
        const match = /REQUIRED POINTS FOR YOUR SIDE[^\n]*\n\d+\. "([^"]+)"/.exec(user);
        return match ? `Pro: ${match[1]}` : 'Pro: Cars crowd out people, and the data shows it.';
      }
      if (/You are Con/.test(system)) return 'Con: Shops lose customers who drive in.';
      if (/You are Referee/.test(system)) return 'PLACE: cellar. CARRYING: lamp.';
      if (/You are a careful writer/.test(system)) return 'The boiler has been broken since Monday. Please fix it this week.';
      if (/You are a sharp, fair editor/.test(system)) return /Check the final draft/.test(user) ? 'APPROVED. The note says what is wrong and what you need.' : 'Name the day the boiler broke.';
      if (/You are Narrator/.test(system)) return /Set the scene/.test(user) ? 'You stand at a small door. What do you do?' : 'The door opens onto a cellar. What now?';
      return 'ok';
    },
  },
}));
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
}));

const mount = () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { RoundtableScreen } = require('../../src/roundtable/RoundtableScreen');
  return { rtl, view: rtl.render(React.createElement(RoundtableScreen)) };
};

it('a debate runs side against side and ends with the judge\'s verdict', async () => {
  const { rtl, view } = mount();
  rtl.fireEvent.press(view.getByTestId('roundtable-format-debate'));
  expect(view.getByTestId('roundtable-blurb').props.children).toMatch(/judge scores the evidence/);
  rtl.fireEvent.press(view.getByTestId('roundtable-rounds-down'));
  rtl.fireEvent.press(view.getByTestId('roundtable-rounds-down'));
  rtl.fireEvent.press(view.getByTestId('roundtable-rounds-down'));
  expect(view.getByTestId('roundtable-rounds').props.children).toBe(1);
  rtl.fireEvent.press(view.getByTestId('roundtable-start')); // no topic yet: nothing starts
  expect(view.queryByTestId('roundtable-run')).toBeNull();
  rtl.fireEvent.changeText(view.getByTestId('roundtable-topic'), 'Should cities ban cars downtown?');
  rtl.fireEvent.press(view.getByTestId('roundtable-start'));
  await rtl.waitFor(() => expect(view.getByText(/Verdict: Pro/)).toBeTruthy(), { timeout: 8000 });
  expect(view.getAllByText(/Cars crowd out people/)).toHaveLength(2); // opening and closing, with the "Pro:" prefix the model added stripped
  expect(view.getAllByText(/Shops lose customers/)).toHaveLength(2);
  expect(view.getByTestId('roundtable-progress').props.children.join('')).toMatch(/5 of 5 steps · finished/);

  // A finished debate becomes an episode in the podcast player: one voice per side, the judge a third.
  rtl.fireEvent.press(view.getByTestId('roundtable-episode'));
  expect(mockNavigate).toHaveBeenCalledWith('Study', expect.objectContaining({ projectId: expect.stringMatching(/^roundtable:/) }));
  const { useStudyStore } = require('../../src/study/store');
  const [episode] = Object.values(useStudyStore.getState().saved)[0] as { podcast: { host: string; text: string }[]; hosts: number }[];
  expect(episode.podcast.map((l) => l.host)).toEqual(['A', 'B', 'A', 'B', 'C']);
  expect(episode.hosts).toBe(3);
}, 30000);

it('a game waits for you, then carries on from what you did', async () => {
  const { rtl, view } = mount();
  rtl.fireEvent.press(view.getByTestId('roundtable-format-game'));
  rtl.fireEvent.changeText(view.getByTestId('roundtable-topic'), 'A lighthouse keeper finds a door');
  rtl.fireEvent.press(view.getByTestId('roundtable-start'));
  await rtl.waitFor(() => expect(view.getByTestId('roundtable-player')).toBeTruthy(), { timeout: 8000 });
  expect(view.getByText(/You stand at a small door/)).toBeTruthy();
  rtl.fireEvent.changeText(view.getByTestId('roundtable-reply'), 'I open the door');
  rtl.fireEvent.press(view.getByTestId('roundtable-send'));
  await rtl.waitFor(() => expect(view.getByText(/The door opens onto a cellar/)).toBeTruthy(), { timeout: 8000 });
  expect(view.getByText('I open the door')).toBeTruthy(); // your own turn is in the transcript
  expect(view.queryByText(/PLACE: cellar/)).toBeNull(); // the referee's notes stay hidden
}, 30000);

it('leaving while a turn is being written does not bring the old session back when that turn finishes', async () => {
  const { rtl, view } = mount();
  let release: () => void = () => undefined;
  mockHold = new Promise<void>((r) => { release = r; });
  rtl.fireEvent.changeText(view.getByTestId('roundtable-topic'), 'Should cities ban cars downtown?');
  rtl.fireEvent.press(view.getByTestId('roundtable-start'));
  await rtl.waitFor(() => expect(view.getByTestId('roundtable-speaking')).toBeTruthy());
  rtl.fireEvent.press(view.getByLabelText('Back'));
  expect(view.getByTestId('roundtable-setup')).toBeTruthy();
  await rtl.act(async () => { release(); mockHold = null; await new Promise((r) => setTimeout(r, 100)); });
  expect(view.queryByTestId('roundtable-run')).toBeNull(); // still on the setup screen
  expect(view.getByTestId('roundtable-setup')).toBeTruthy();
}, 30000);

it('lets the person type the round count and require specific points, and shows whether each side said them', async () => {
  mockSeenPrompts = [];
  const { rtl, view } = mount();
  rtl.fireEvent.press(view.getByTestId('roundtable-format-debate'));
  rtl.fireEvent.changeText(view.getByTestId('roundtable-rounds-input'), '5');
  expect(view.getByTestId('roundtable-rounds').props.children).toBe(5);
  rtl.fireEvent.changeText(view.getByTestId('roundtable-rounds-input'), '1');
  expect(view.getByTestId('roundtable-rounds').props.children).toBe(1);

  const burritoPoint = 'It has a bread-like substance surrounding meat, so it is a sandwich.';
  rtl.fireEvent.changeText(view.getByTestId('roundtable-required-text'), burritoPoint);
  rtl.fireEvent.press(view.getByTestId('roundtable-required-add'));
  expect(view.getByTestId('roundtable-required-item-0')).toBeTruthy();
  rtl.fireEvent.press(view.getByTestId('roundtable-required-side-con'));
  rtl.fireEvent.changeText(view.getByTestId('roundtable-required-text'), 'A tortilla is not bread.');
  rtl.fireEvent.press(view.getByTestId('roundtable-required-add'));
  expect(view.getByTestId('roundtable-required-item-1')).toBeTruthy();

  rtl.fireEvent.changeText(view.getByTestId('roundtable-topic'), 'Is a burrito a sandwich?');
  rtl.fireEvent.press(view.getByTestId('roundtable-start'));
  await rtl.waitFor(() => expect(view.getByText(/Verdict: Pro/)).toBeTruthy(), { timeout: 8000 });
  expect(view.getByTestId('roundtable-required-status-0').props.children).toContain(`Said: Pro must say "${burritoPoint}"`);
  expect(view.getByTestId('roundtable-required-status-1').props.children).toContain('Not said: Con must say "A tortilla is not bread."');
  expect(view.getAllByText(/bread-like substance surrounding meat, so it is a sandwich/).length).toBeGreaterThan(0);
  expect(view.getByTestId('roundtable-required-missed-1').props.children).toContain('A tortilla is not bread.');
  // The engine asked Pro again when a reply missed the point, and told the judge the authoritative check.
  expect(mockSeenPrompts.some((text) => text.includes('CORRECTION FROM THE LAST CHECK'))).toBe(true);
  expect(mockSeenPrompts.some((text) => /You are Judge/.test(text) && text.includes('REQUIRED-POINT CHECK') && text.includes('Pro: SAID') && text.includes('Con: NOT SAID'))).toBe(true);
  const { useRoundtables } = require('../../src/roundtable/store');
  const saved = useRoundtables.getState().sessions[0];
  expect(saved.requiredPoints).toHaveLength(2);
  expect(saved.requiredPoints?.[0]).toMatchObject({ side: 'pro', text: burritoPoint });
  view.unmount();
}, 30000);

it('shows clearly different Fewer and More buttons and a number field for typing', () => {
  const { view } = mount();
  expect(view.getByText('Fewer')).toBeTruthy();
  expect(view.getByText('More')).toBeTruthy();
  expect(view.getByText('Or type')).toBeTruthy();
  expect(view.getByTestId('roundtable-rounds-up').props.accessibilityHint).toMatch(/Increase/);
  expect(view.getByTestId('roundtable-rounds-down').props.accessibilityHint).toMatch(/Decrease/);
  expect(view.getByTestId('roundtable-rounds-help').props.children).toMatch(/type a number from 1 to/);
  view.unmount();
});

it('a writer and an editor pass a draft back and forth, up to three rounds, and the editor checks the final draft', async () => {
  const { rtl, view } = mount();
  rtl.fireEvent.press(view.getByTestId('roundtable-format-writer-editor'));
  expect(view.getByTestId('roundtable-blurb').props.children).toMatch(/up to three rounds/);
  rtl.fireEvent.press(view.getByTestId('roundtable-rounds-up'));
  rtl.fireEvent.press(view.getByTestId('roundtable-rounds-up'));
  expect(view.getByTestId('roundtable-rounds').props.children).toBe(3);
  rtl.fireEvent.changeText(view.getByTestId('roundtable-topic'), 'A note to my landlord about the broken boiler');
  rtl.fireEvent.press(view.getByTestId('roundtable-start'));
  await rtl.waitFor(() => expect(view.getByText('Checked: approved by the reviewer.')).toBeTruthy(), { timeout: 8000 });
  expect(view.getByTestId('roundtable-progress').props.children.join('')).toMatch(/8 of 8 steps · finished/);
  expect(view.getAllByText(/Name the day the boiler broke/)).toHaveLength(3);
  expect(view.getAllByText(/The boiler has been broken/)).toHaveLength(4);
}, 30000);

