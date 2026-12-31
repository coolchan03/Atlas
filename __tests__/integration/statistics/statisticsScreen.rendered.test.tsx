/** Statistics screen uses the real parser and regression engine. Only navigation and file saving are mocked. */
import { requireRTL } from '../../harness/nativeBoundary';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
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
  expect(view.getByText('Statistics and Hypothesis Lab')).toBeTruthy();

  rtl.fireEvent.press(view.getByTestId('stats-example'));
  expect(view.getByTestId('stats-table-summary').props.children).toContain('12 data rows, 4 columns');
  expect(view.getByTestId('stats-target-price')).toBeTruthy();

  // F23: the same table can be handed to Formula helper without retyping it.
  mockNavigate.mockClear();
  rtl.fireEvent.press(view.getByTestId('stats-open-formula-button'));
  expect(mockNavigate).toHaveBeenCalledWith('Formula', { sample: expect.stringContaining('size,rooms,age,price') });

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

it('marks results stale and hides results and exports after any data or option change (F06/F07)', async () => {
  const rtl = requireRTL();
  const React = require('react');
  const exports = require('../../../src/statistics/exportFiles');
  (exports.saveStatisticsCsv as jest.Mock).mockClear();
  const { StatisticsScreen } = require('../../../src/screens/StatisticsScreen');
  const view = rtl.render(React.createElement(StatisticsScreen));
  rtl.fireEvent.press(view.getByTestId('stats-example'));
  expect(view.getByTestId('stats-holdout-tail').props.accessibilityState.selected).toBe(true);
  rtl.fireEvent.press(view.getByTestId('stats-run'));
  expect(view.getByTestId('stats-result')).toBeTruthy();
  expect(view.queryByTestId('stats-stale')).toBeNull();

  // Changing the holdout row order hides the old result and shows the rerun card.
  rtl.fireEvent.press(view.getByTestId('stats-holdout-random'));
  expect(view.getByTestId('stats-holdout-random').props.accessibilityState.selected).toBe(true);
  expect(view.getByTestId('stats-stale')).toBeTruthy();
  expect(String(view.getByTestId('stats-stale').props.children)).toBeTruthy();
  expect(view.queryByTestId('stats-result')).toBeNull();
  expect(view.queryByTestId('stats-export-csv')).toBeNull();

  // Rerunning with the random split returns fresh results and the interpretation names the split.
  rtl.fireEvent.press(view.getByTestId('stats-run'));
  expect(view.getByTestId('stats-result')).toBeTruthy();
  expect(view.queryByTestId('stats-stale')).toBeNull();
  expect(String(view.getByTestId('stats-holdout').props.children)).toContain('fixed-seed random 2 rows (seed 42)');
  expect(String(view.getByTestId('stats-cv').props.children)).toContain('fixed-seed random order, seed 42');
  expect(view.getAllByText(/5-fold cross-validation with a fixed-seed random order \(seed 42\)/).length).toBeGreaterThan(0);
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('stats-export-csv')); });
  expect(exports.saveStatisticsCsv).toHaveBeenCalledTimes(1);

  // Changing a numeric option and the data also marks the result stale.
  rtl.fireEvent.changeText(view.getByTestId('stats-holdout-input'), '30');
  expect(view.getByTestId('stats-stale')).toBeTruthy();
  expect(view.queryByTestId('stats-result')).toBeNull();
  rtl.fireEvent.press(view.getByTestId('stats-run'));
  rtl.fireEvent.changeText(view.getByTestId('stats-data'), 'x,y\n1,2\n2,4\n3,6\n4,8\n5,10');
  expect(view.queryByTestId('stats-result')).toBeNull();
  expect(view.queryByTestId('stats-stale')).toBeNull();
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
