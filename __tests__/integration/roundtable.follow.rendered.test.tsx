/** Roundtable transcript smart follow: scrolling up pauses auto-follow and Jump to latest resumes it. */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

let mockHold: Promise<void> | null = null;
let mockCalls = 0;
jest.mock('../../src/roundtable/localModel', () => ({
  roundtableModelInfo: () => ({ mode: 'local', name: 'Test model', id: 'test-model' }),
  roundtableModelNote: () => 'Test model note.',
  createRoundtable: () => ({
    mode: 'local',
    ask: async (_system: string, user: string) => {
      mockCalls += 1;
      if (mockHold && mockCalls >= 2) await mockHold;
      if (/You are Pro/.test(_system)) return 'Pro: Cars crowd out people, and the data shows it.';
      if (/You are Con/.test(_system)) return 'Con: Shops lose customers who drive in.';
      if (/You are Judge/.test(_system)) return 'Verdict: Pro. The cost argument was better supported.';
      return `Reply to: ${user.slice(0, 20)}`;
    },
    useModel: async () => undefined,
    modelUsed: () => 'test-model',
    restore: async () => undefined,
  }),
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

it('pauses auto-follow when the reader scrolls up, counts new turns, and Jump to latest resumes following', async () => {
  mockHold = null;
  mockCalls = 0;
  const { rtl, view } = mount();
  rtl.fireEvent.press(view.getByTestId('roundtable-format-debate'));
  rtl.fireEvent.press(view.getByTestId('roundtable-rounds-decrement'));
  rtl.fireEvent.press(view.getByTestId('roundtable-rounds-decrement'));
  rtl.fireEvent.changeText(view.getByTestId('roundtable-topic'), 'Should cities ban cars downtown?');
  let release: () => void = () => undefined;
  mockHold = new Promise<void>((resolve) => { release = resolve; });
  rtl.fireEvent.press(view.getByTestId('roundtable-start'));
  await rtl.waitFor(() => expect(view.getByText(/Cars crowd out people/)).toBeTruthy(), { timeout: 8000 });
  await rtl.waitFor(() => expect(view.getByTestId('roundtable-speaking')).toBeTruthy(), { timeout: 8000 });

  const scroller = view.getByTestId('roundtable-run');
  rtl.fireEvent.scroll(scroller, { nativeEvent: { contentOffset: { y: 20 }, contentSize: { height: 1400 }, layoutMeasurement: { height: 500 } } });
  await rtl.waitFor(() => expect(view.getByTestId('roundtable-jump-latest')).toBeTruthy());
  expect(view.getByText('Jump to latest')).toBeTruthy();

  await rtl.act(async () => { release(); mockHold = null; });
  await rtl.waitFor(() => expect(view.getAllByText(/Shops lose customers/).length).toBeGreaterThan(0), { timeout: 8000 });
  expect(view.getAllByText(/Cars crowd out people/).length).toBeGreaterThan(0); // old text stays available while paused
  await rtl.act(async () => { rtl.fireEvent(scroller, 'contentSizeChange', 400, 1800); });
  await rtl.waitFor(() => expect(view.getByText(/Jump to latest \(\d+ new\)/)).toBeTruthy(), { timeout: 8000 });

  rtl.fireEvent.press(view.getByTestId('roundtable-jump-latest'));
  await rtl.waitFor(() => expect(view.queryByTestId('roundtable-jump-latest')).toBeNull());
  expect(view.getByTestId('roundtable-run')).toBeTruthy();

  // The follow toggle can pause again and shows Jump to latest without a count.
  rtl.fireEvent.press(view.getByTestId('roundtable-follow-latest'));
  await rtl.waitFor(() => expect(view.getByText('Jump to latest')).toBeTruthy());
  rtl.fireEvent.press(view.getByTestId('roundtable-jump-latest'));
  await rtl.waitFor(() => expect(view.queryByTestId('roundtable-jump-latest')).toBeNull());
  await rtl.waitFor(() => expect(view.getByText(/Verdict: Pro/)).toBeTruthy(), { timeout: 8000 });
  view.unmount();
}, 30000);
