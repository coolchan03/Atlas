/**
 * Tapping a question in the Teach the AI question bank only opens it. Approving, rejecting and removing are separate, labelled
 * buttons, so a stray tap can no longer reject an answer. Fakes only the device boundary.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: {} }),
}));

it('a tap opens a question without changing it; the buttons approve, reject or remove it', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { LearningScreen } = require('../../../src/screens/LearningScreen');
  const { useLearningStore, newItem } = require('../../../src/learning/store');
  const { NO_AGENT } = require('../../../src/learning/agents');

  const item = newItem('What is the filing deadline?', 1, 'approved');
  rtl.act(() => { useLearningStore.getState().addItems(NO_AGENT, [item]); });
  const status = () => useLearningStore.getState().get(NO_AGENT).bank.find((b: any) => b.id === item.id);

  const view = rtl.render(React.createElement(LearningScreen));
  rtl.fireEvent.press(view.getByTestId('learning-advanced')); // the question bank is under More options
  rtl.fireEvent.press(view.getByTestId(`bank-row-${item.id}`));
  expect(status().status).toBe('approved'); // opened, not rejected
  expect(view.getByTestId(`bank-reject-${item.id}`)).toBeTruthy();

  rtl.fireEvent.press(view.getByTestId(`bank-reject-${item.id}`));
  expect(status().status).toBe('rejected');
  expect(status().reason).toBe('Rejected by you');
  expect(view.queryByTestId(`bank-reject-${item.id}`)).toBeNull(); // the panel closes after a choice

  rtl.fireEvent.press(view.getByTestId(`bank-row-${item.id}`));
  rtl.fireEvent.press(view.getByTestId(`bank-approve-${item.id}`));
  expect(status().status).toBe('approved');

  rtl.fireEvent.press(view.getByTestId(`bank-row-${item.id}`));
  rtl.fireEvent.press(view.getByTestId(`bank-remove-${item.id}`));
  expect(status().status).toBe('dropped');
  expect(view.queryByTestId(`bank-row-${item.id}`)).toBeNull(); // removed questions leave the list
});

it('while learning runs, a rejected question can still be approved but an approved one is locked with a reason', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { ctl } = require('../../../src/learning/engineShared');
  const { LearningScreen } = require('../../../src/screens/LearningScreen');
  const { useLearningStore, newItem } = require('../../../src/learning/store');
  const { NO_AGENT } = require('../../../src/learning/agents');

  const rejected = newItem('Which indicators predict price moves?', 1, 'rejected');
  const approved = newItem('What is the filing deadline?', 1, 'approved');
  rtl.act(() => { useLearningStore.getState().addItems(NO_AGENT, [rejected, approved]); });
  const statusOf = (id: string) => useLearningStore.getState().get(NO_AGENT).bank.find((b: any) => b.id === id).status;

  ctl.running = true;
  try {
    const view = rtl.render(React.createElement(LearningScreen));
    rtl.fireEvent.press(view.getByTestId('learning-advanced'));
    rtl.fireEvent.press(view.getByTestId(`bank-row-${rejected.id}`));
    rtl.fireEvent.press(view.getByTestId(`bank-approve-${rejected.id}`));
    expect(statusOf(rejected.id)).toBe('approved');

    rtl.fireEvent.press(view.getByTestId(`bank-row-${approved.id}`));
    expect(view.getByTestId(`bank-locked-${approved.id}`)).toBeTruthy();
    rtl.fireEvent.press(view.getByTestId(`bank-reject-${approved.id}`));
    expect(statusOf(approved.id)).toBe('approved'); // left alone while the loop may be using it
  } finally {
    ctl.running = false;
  }
});

it('says plainly whether the AI is using the internet, including when off-grid mode blocks it', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { LearningScreen } = require('../../../src/screens/LearningScreen');
  const { useLearningStore } = require('../../../src/learning/store');
  const { useOffGrid } = require('../../../src/atlasTools/offGridState');
  const { NO_AGENT } = require('../../../src/learning/agents');

  rtl.act(() => { useOffGrid.setState({ on: false }); useLearningStore.getState().setConfig(NO_AGENT, { useWeb: false }); });
  const view = rtl.render(React.createElement(LearningScreen));
  expect(view.getByText('Internet: not used')).toBeTruthy();
  expect(view.getByTestId('web-status-used').props.children).toMatch(/No sources used yet|none from the web/);

  rtl.act(() => { useLearningStore.getState().setConfig(NO_AGENT, { useWeb: true }); });
  expect(view.getByText('Internet: used')).toBeTruthy();

  rtl.act(() => { useOffGrid.setState({ on: true }); });
  expect(view.getByText('Internet: asked for, but blocked')).toBeTruthy();
  rtl.act(() => { useOffGrid.setState({ on: false }); });
});
