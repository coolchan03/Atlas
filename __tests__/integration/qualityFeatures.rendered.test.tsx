/**
 * Small conveniences, driven through the real screens: typed text stays when a screen is left, what was run before is one tap
 * away, methods can be found, results copied, forms cleared, dates picked without typing and a run shows how long it has taken.
 */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), replace: jest.fn() }),
  useRoute: () => ({ params: {} }),
}));

afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

const load = () => {
  installNativeBoundary({ fs: true });
  return { rtl: requireRTL(), React: require('react'), RN: require('react-native') };
};

it('finds a science method, keeps the figures, runs with Ctrl+Enter, copies the result and clears the form', () => {
  const { rtl, React, RN } = load();
  const copied = jest.spyOn(RN.Clipboard, 'setString').mockImplementation(() => undefined);
  const { AnalysisToolsScreen } = require('../../src/screens/AnalysisToolsScreen');
  const screen = () => rtl.render(React.createElement(AnalysisToolsScreen));
  const view = screen();

  rtl.fireEvent.changeText(view.getByTestId('analysis-search'), 'unit conv');
  expect(view.queryByTestId('analysis-method-equation')).toBeNull();
  rtl.fireEvent.press(view.getByTestId('analysis-method-units'));
  rtl.fireEvent.changeText(view.getByTestId('analysis-field-value'), '3');
  rtl.fireEvent.changeText(view.getByTestId('analysis-field-from'), 'km');
  rtl.fireEvent.changeText(view.getByTestId('analysis-field-to'), 'm');
  rtl.fireEvent(view.getByTestId('analysis-field-to'), 'keyPress', { nativeEvent: { key: 'Enter', ctrlKey: true } });
  expect(view.getByTestId('analysis-headline')).toHaveTextContent('3 km is the same as 3000 m.');
  rtl.fireEvent.press(view.getByTestId('analysis-copy'));
  expect(copied).toHaveBeenCalledWith(expect.stringContaining('3000 m'));
  view.unmount();

  // Coming back: the method is listed as used recently and the figures are still in the boxes.
  const again = screen();
  rtl.fireEvent.press(again.getByTestId('analysis-recent-units'));
  expect(again.getByTestId('analysis-field-value').props.value).toBe('3');
  rtl.fireEvent.press(again.getByTestId('analysis-clear'));
  expect(again.getByTestId('analysis-field-value').props.value).toBe('');
  expect(again.queryByTestId('analysis-clear')).toBeNull();
});

it('keeps a half-typed instruction, and offers what was run before with a way to clear that list', () => {
  const { rtl, React } = load();
  const { useKept } = require('../../src/drafts/keptText');
  const { RoundtableScreen } = require('../../src/roundtable/RoundtableScreen');
  useKept.getState().remember('roundtable', 'Should we raise our monthly price?');
  const view = rtl.render(React.createElement(RoundtableScreen));
  rtl.fireEvent.changeText(view.getByTestId('roundtable-topic'), 'Half a thou');
  view.unmount();

  const again = rtl.render(React.createElement(RoundtableScreen));
  expect(again.getByTestId('roundtable-topic').props.value).toBe('Half a thou');
  rtl.fireEvent.press(again.getByTestId('recent-roundtable-0'));
  expect(again.getByTestId('roundtable-topic').props.value).toBe('Should we raise our monthly price?');
  rtl.fireEvent.press(again.getByTestId('recent-roundtable-forget'));
  expect(again.queryByTestId('recent-roundtable')).toBeNull();
});

it('fills a next step date with one tap', () => {
  const { rtl, React } = load();
  const { useContacts } = require('../../src/crm/contactStore');
  const { PeopleScreen } = require('../../src/crm/PeopleScreen');
  const { localDay } = require('../../src/utils/localDay');
  const view = rtl.render(React.createElement(PeopleScreen));
  rtl.fireEvent.changeText(view.getByTestId('people-name'), 'Sam Lee');
  rtl.fireEvent.press(view.getByTestId('people-add'));
  rtl.fireEvent.press(view.getByTestId('person-Sam Lee'));
  rtl.fireEvent.press(view.getByTestId('person-edit-day-Sam Lee-tomorrow'));
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  expect(view.getByTestId('person-edit-date-Sam Lee').props.value).toBe(localDay(tomorrow));
  expect(useContacts.getState().contacts).toHaveLength(1);
});

it('counts the time a run has been going', () => {
  const { rtl, React } = load();
  const { RunningBar } = require('../../src/components/RunningBar');
  jest.useFakeTimers();
  const view = rtl.render(React.createElement(RunningBar, { title: 'CEO is writing', people: [], onStop: () => undefined }));
  expect(view.getByTestId('running-bar-elapsed')).toHaveTextContent('0:00');
  rtl.act(() => { jest.advanceTimersByTime(65000); });
  expect(view.getByTestId('running-bar-elapsed')).toHaveTextContent('1:05');
});
