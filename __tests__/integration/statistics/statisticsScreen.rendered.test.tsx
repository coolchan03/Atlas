/** Statistics screen uses the real parser and regression engine. Only navigation and file saving are mocked. */
import { requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: {} }),
}));
jest.mock('../../../src/statistics/exportFiles', () => ({
  saveStatisticsCsv: jest.fn(async () => 'statistics-price.csv'),
  saveStatisticsXlsx: jest.fn(async () => 'statistics-price.xlsx'),
}));

it('runs a regression from the example data, shows real numbers and saves an export', async () => {
  const rtl = requireRTL();
  const React = require('react');
  const { StatisticsScreen } = require('../../../src/screens/StatisticsScreen');
  const view = rtl.render(React.createElement(StatisticsScreen));
  expect(view.getByText('Statistics')).toBeTruthy();

  rtl.fireEvent.press(view.getByTestId('stats-example'));
  expect(view.getByTestId('stats-table-summary').props.children).toContain('12 data rows, 4 columns');
  expect(view.getByTestId('stats-target-price')).toBeTruthy();

  rtl.fireEvent.press(view.getByTestId('stats-run'));
  expect(view.getByTestId('stats-result')).toBeTruthy();
  expect(view.getByTestId('stats-r2').props.children).not.toBe('');
  expect(view.getByTestId('stats-coef-0')).toBeTruthy();
  expect(view.getByTestId('stats-summary-text').props.children).toContain('price explained by size, rooms, age');
  expect(view.getByTestId('stats-holdout')).toBeTruthy();
  expect(view.getByTestId('stats-cv')).toBeTruthy();
  expect(view.getByTestId('stats-chart-actual')).toBeTruthy();
  expect(view.getByTestId('stats-chart-residuals')).toBeTruthy();
  const summary = view.getByTestId('stats-interpretation-0').props.children as string;
  expect(summary).toContain('R² =');
  expect(view.getByTestId('stats-interpretation-1').props.children).toContain('associated on average');

  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('stats-export-csv')); });
  expect(view.getByTestId('stats-export-note').props.children).toBe('Saved statistics-price.csv.');
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('stats-export-xlsx')); });
  expect(view.getByTestId('stats-export-note').props.children).toBe('Saved statistics-price.xlsx.');
});

it('lets the person pick columns, change options and shows clear data errors', () => {
  const rtl = requireRTL();
  const React = require('react');
  const { StatisticsScreen } = require('../../../src/screens/StatisticsScreen');
  const view = rtl.render(React.createElement(StatisticsScreen));

  rtl.fireEvent.changeText(view.getByTestId('stats-data'), 'x,y,z\n1,2,5\n2,4,8\n3,6,11\n4,8,14\n5,10,17');
  expect(view.queryByTestId('stats-result')).toBeNull();
  rtl.fireEvent.press(view.getByTestId('stats-target-y'));
  expect(view.getByTestId('stats-target-y').props.accessibilityState.selected).toBe(true);
  rtl.fireEvent.press(view.getByTestId('stats-confidence-99'));
  rtl.fireEvent.press(view.getByTestId('stats-missing-mean'));
  rtl.fireEvent.press(view.getByTestId('stats-predictor-z'));
  rtl.fireEvent.changeText(view.getByTestId('stats-folds'), '1');
  rtl.fireEvent.press(view.getByTestId('stats-run'));
  expect(view.getByTestId('stats-error').props.children).toMatch(/folds/);
  rtl.fireEvent.changeText(view.getByTestId('stats-folds'), '0');
  rtl.fireEvent.press(view.getByTestId('stats-run'));
  expect(view.getByTestId('stats-result')).toBeTruthy();
  expect(view.queryByTestId('stats-error')).toBeNull();

  rtl.fireEvent.changeText(view.getByTestId('stats-data'), 'x,y\n1,2\nbad,4\n3,6');
  rtl.fireEvent.press(view.getByTestId('stats-run'));
  expect(view.getByTestId('stats-error').props.children).toContain('Row 2, column "x": "bad" is not a number.');

  rtl.fireEvent.changeText(view.getByTestId('stats-data'), 'x,x\n1,2\n3,4');
  expect(view.getByTestId('stats-parse-error').props.children).toMatch(/appears more than once/);
  expect(view.queryByTestId('stats-run')).toBeNull();
});
