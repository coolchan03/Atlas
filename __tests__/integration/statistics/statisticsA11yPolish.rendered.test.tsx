/** Statistics: headings and live error/export announcements for screen readers. */
import { requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: {} }),
}));
jest.mock('../../../src/statistics/exportFiles', () => ({
  saveStatisticsCsv: jest.fn(async () => 'stats.csv'),
  saveStatisticsXlsx: jest.fn(async () => 'stats.xlsx'),
}));

it('marks statistics sections as headings and announces errors and export results', async () => {
  const rtl = requireRTL();
  const React = require('react');
  const { StatisticsScreen } = require('../../../src/screens/StatisticsScreen');
  const view = rtl.render(React.createElement(StatisticsScreen));

  expect(view.getByText('DATA').props.accessibilityRole).toBe('header');
  rtl.fireEvent.press(view.getByTestId('stats-example'));
  expect(view.getByTestId('stats-table-summary').props.accessibilityLiveRegion).toBe('polite');
  expect(view.getByText('WHAT TO DO').props.accessibilityRole).toBe('header');
  expect(view.getByText('TARGET (WHAT TO EXPLAIN)').props.accessibilityRole).toBe('header');
  expect(view.getByText('PREDICTORS').props.accessibilityRole).toBe('header');
  expect(view.getByText('OPTIONS').props.accessibilityRole).toBe('header');

  rtl.fireEvent.changeText(view.getByTestId('stats-folds'), '1');
  rtl.fireEvent.press(view.getByTestId('stats-run'));
  expect(view.getByTestId('stats-error').props.accessibilityRole).toBe('alert');
  expect(view.getByTestId('stats-error').props.accessibilityLiveRegion).toBe('polite');

  rtl.fireEvent.changeText(view.getByTestId('stats-folds'), '0');
  rtl.fireEvent.press(view.getByTestId('stats-run'));
  expect(view.getByText('Model summary').props.accessibilityRole).toBe('header');
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('stats-export-csv')); });
  expect(view.getByTestId('stats-export-note').props.accessibilityLiveRegion).toBe('polite');

  rtl.fireEvent.changeText(view.getByTestId('stats-data'), 'x,x\n1,2');
  expect(view.getByTestId('stats-parse-error').props.accessibilityRole).toBe('alert');
  expect(view.getByTestId('stats-parse-error').props.accessibilityLiveRegion).toBe('polite');
});
