/** Self-check: runner failures show an alert, can retry, and result status is read out. */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

const mockNavigate = jest.fn();
const mockRunChecks = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
}));
jest.mock('../../src/diagnostics/selfCheck', () => ({
  ...jest.requireActual('../../src/diagnostics/selfCheck'),
  runChecks: (...args: unknown[]) => mockRunChecks(...args),
  defaultChecks: () => [],
}));

beforeEach(() => {
  jest.clearAllMocks();
  installNativeBoundary({ fs: true });
});

it('shows an alert when the runner fails, then clears it on a successful retry', async () => {
  const rtl = requireRTL();
  const React = require('react');
  const { SelfCheckScreen } = require('../../src/screens/SelfCheckScreen');
  mockRunChecks.mockRejectedValueOnce(new Error('The check runner broke.'));
  const view = rtl.render(React.createElement(SelfCheckScreen, { checks: [] }));
  rtl.fireEvent.press(view.getByTestId('selfcheck-run'));

  await rtl.waitFor(() => expect(view.getByTestId('selfcheck-error').props.children).toBe('The check runner broke.'));
  expect(view.getByTestId('selfcheck-error').props.accessibilityRole).toBe('alert');
  expect(view.queryByTestId('selfcheck-summary')).toBeNull();

  mockRunChecks.mockImplementationOnce(async (_checks: unknown, onResult?: (r: unknown) => void) => {
    onResult?.({ id: 'a', name: 'Search your documents', status: 'pass', detail: 'Ready.', ms: 4 });
    return [];
  });
  rtl.fireEvent.press(view.getByTestId('selfcheck-run'));
  await rtl.waitFor(() => expect(view.getByTestId('selfcheck-a')).toBeTruthy());
  expect(view.queryByTestId('selfcheck-error')).toBeNull();
  expect(view.getByLabelText('Search your documents: pass. Ready.')).toBeTruthy();
});
