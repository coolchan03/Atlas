/** Audit A03 UI: the readiness card runs a real harmless probe and records the receipt in the store. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: undefined }),
}));

it('runs the calculator readiness check from the UI and records a passing receipt', async () => {
  installNativeBoundary({ fs: true });
  const { render, fireEvent, waitFor } = requireRTL();
  const React = require('react');
  const { ReadinessChecksCard } = require('../../../src/components/ReadinessChecksCard');
  const { useAcceptanceStore } = require('../../../src/acceptance/store');
  useAcceptanceStore.setState({ receipts: [] });

  const screen = render(React.createElement(ReadinessChecksCard));
  expect(screen.getByTestId('readiness-label-calculator')).toBeTruthy();
  fireEvent.press(screen.getByTestId('readiness-check-calculator'));
  await waitFor(() => expect(String(screen.getByTestId('readiness-last-result').props.children.join(''))).toMatch(/calculator: pass/));
  const receipt = useAcceptanceStore.getState().receipts.find((item: { kind: string; targetId: string }) => item.kind === 'tool' && item.targetId === 'calculator');
  expect(receipt).toMatchObject({ status: 'pass', resultType: 'string' });
});
