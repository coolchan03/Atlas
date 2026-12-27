/**
 * Shared Statistics / Hypothesis Lab analysis workflow (audit A09): one table parsed once gives the same engine
 * result and presentation through the Statistics panel, the Hypothesis Analysis tab, both handoffs and CSV parsing.
 */
import { requireRTL } from '../../harness/nativeBoundary';
import { parseDataset, datasetToCsv, datasetToTable } from '../../../src/hypothesis/dataset';
import { openDatasetInStatistics } from '../../../src/hypothesis/handoff';
import { analyzeTable } from '../../../src/statistics/analysisTable';
import { parseDataText } from '../../../src/statistics/parse';
import { buildAnalysisPresentation } from '../../../src/statistics/presentation';
import {
  clearStatisticsHandoff, peekStatisticsHandoff, setStatisticsHandoff, takeStatisticsHandoff,
} from '../../../src/statistics/handoff';
import type { AnalysisOutcome, TableAnalysisConfig } from '../../../src/statistics/analysisTypes';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
  useRoute: () => ({ params: {} }),
}));

const CSV = [
  'arm,score,pre,post',
  'A,10,12,13',
  'A,12,14,15',
  'A,14,16,18',
  'A,16,15,19',
  'A,18,18,20',
  'B,22,20,21',
  'B,25,22,24',
  'B,27,24,25',
  'B,30,26,29',
  'B,33,28,31',
].join('\n');

const TWO_SAMPLE: TableAnalysisConfig = { kind: 'two-sample', groupColumn: 'arm', valueColumn: 'score' };
const PAIRED: TableAnalysisConfig = { kind: 'paired', xColumn: 'pre', yColumn: 'post' };

function resultOf(outcome: AnalysisOutcome) {
  if (!outcome.ok) throw new Error(outcome.error);
  return outcome.result;
}

function parseCsv() {
  const parsed = parseDataset({ text: CSV, fileName: 'scores.csv' });
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.dataset;
}

function expectReportMatches(view: ReturnType<ReturnType<typeof requireRTL>['render']>, prefix: string, result: ReturnType<typeof resultOf>) {
  const presentation = buildAnalysisPresentation(result);
  expect(view.getByTestId(`${prefix}-analysis-report`)).toBeTruthy();
  expect(view.getByTestId(`${prefix}-analysis-title`).props.children).toBe(presentation.title);
  expect(view.getByTestId(`${prefix}-analysis-summary`).props.children).toBe(presentation.summary);
  expect(view.getByTestId(`${prefix}-analysis-decision`).props.children).toBe(presentation.decision);
  expect(view.getByTestId(`${prefix}-analysis-metric-0`).props.children).toBe(presentation.metrics[0].value);
  expect(view.getByTestId(`${prefix}-analysis-group-0`)).toBeTruthy();
  expect(view.getByTestId(`${prefix}-analysis-assumptions-0`).props.children).toBe(presentation.assumptions[0]);
  expect(view.getByTestId(`${prefix}-analysis-interpretation-0`).props.children).toBe(presentation.interpretation[0]);
  return presentation;
}

beforeEach(() => {
  mockNavigate.mockClear();
  clearStatisticsHandoff();
});

it('gives the same result for the Hypothesis dataset, the Statistics handoff CSV and the direct table', () => {
  const dataset = parseCsv();
  const fromDataset = resultOf(analyzeTable(datasetToTable(dataset), TWO_SAMPLE));

  const csv = datasetToCsv(dataset);
  setStatisticsHandoff(csv, 'scores.csv');
  expect(peekStatisticsHandoff()).toEqual({ dataText: csv, fileName: 'scores.csv' });
  const taken = takeStatisticsHandoff();
  expect(taken?.dataText).toBe(csv);
  expect(peekStatisticsHandoff()).toBeNull();
  const parsedBack = parseDataText(taken?.dataText ?? '');
  expect(parsedBack.error).toBeNull();
  const fromCsv = resultOf(analyzeTable(parsedBack.table!, TWO_SAMPLE));
  expect(fromCsv).toEqual(fromDataset);
  expect(JSON.stringify(fromCsv)).toBe(JSON.stringify(fromDataset));

  openDatasetInStatistics({ navigate: mockNavigate }, dataset);
  expect(mockNavigate).toHaveBeenCalledWith('Statistics', { dataText: csv });
  const handoffData = mockNavigate.mock.calls[0][1].dataText as string;
  const fromHypothesisHandoff = resultOf(analyzeTable(parseDataText(handoffData).table!, TWO_SAMPLE));
  expect(fromHypothesisHandoff).toEqual(fromDataset);
});

it('renders identical two-sample results and talks to the same interactive chart in Statistics', () => {
  const dataset = parseCsv();
  const table = datasetToTable(dataset);
  const result = resultOf(analyzeTable(table, TWO_SAMPLE));
  const rtl = requireRTL();
  const React = require('react');
  const { StatisticsAnalysisPanel } = require('../../../src/components/StatisticsAnalysisPanel');
  const view = rtl.render(React.createElement(StatisticsAnalysisPanel, { table, testIDPrefix: 'stats', initialKind: 'two-sample' }));
  expect(view.getByTestId('stats-analysis-group-arm').props.accessibilityState).toMatchObject({ selected: true });
  expect(view.getByTestId('stats-analysis-value-score').props.accessibilityState).toMatchObject({ selected: true });
  rtl.fireEvent.press(view.getByTestId('stats-analysis-run'));
  const presentation = expectReportMatches(view, 'stats', result);
  expect(presentation.charts[0].type).toBe('interval');
  const row = view.getByTestId('analysis-two-sample-interval-interval-0');
  rtl.fireEvent.press(row);
  expect(view.getByTestId('analysis-two-sample-interval-readout').props.children).toMatch(/A: /);
  expect(view.getByTestId('stats-analysis-two-sample-interval')).toBeTruthy();
});

it('lets a two-sample test choose which two of three or more groups to compare', () => {
  const parsed = parseDataText('arm,score\nA,1\nA,2\nB,3\nB,4\nC,5\nC,6');
  const table = parsed.table!;
  const expected = resultOf(analyzeTable(table, { kind: 'two-sample', groupColumn: 'arm', valueColumn: 'score', firstGroup: 'C', secondGroup: 'A' }));
  const rtl = requireRTL();
  const React = require('react');
  const { StatisticsAnalysisPanel } = require('../../../src/components/StatisticsAnalysisPanel');
  const view = rtl.render(React.createElement(StatisticsAnalysisPanel, { table, testIDPrefix: 'stats', initialKind: 'two-sample' }));
  expect(view.getByTestId('stats-analysis-first-group-A').props.accessibilityState).toMatchObject({ selected: true });
  expect(view.getByTestId('stats-analysis-second-group-B').props.accessibilityState).toMatchObject({ selected: true });
  rtl.fireEvent.press(view.getByTestId('stats-analysis-first-group-C'));
  rtl.fireEvent.press(view.getByTestId('stats-analysis-second-group-A'));
  rtl.fireEvent.press(view.getByTestId('stats-analysis-run'));
  expectReportMatches(view, 'stats', expected);
});

it('offers only groups with numeric values in the selected value column and clears stale group picks', () => {
  const parsed = parseDataText('arm,score,other\nA,1,10\nA,2,11\nB,3,12\nB,4,13\nC,5,14\nC,6,15\nD,,16\nD,,17');
  const table = parsed.table!;
  const rtl = requireRTL();
  const React = require('react');
  const { StatisticsAnalysisPanel } = require('../../../src/components/StatisticsAnalysisPanel');
  const view = rtl.render(React.createElement(StatisticsAnalysisPanel, { table, testIDPrefix: 'stats', initialKind: 'two-sample' }));
  expect(view.queryByTestId('stats-analysis-first-group-D')).toBeNull();
  expect(view.getByTestId('stats-analysis-second-group-B')).toBeTruthy();
  rtl.fireEvent.press(view.getByTestId('stats-analysis-value-other'));
  expect(view.getByTestId('stats-analysis-first-group-D')).toBeTruthy();
  rtl.fireEvent.press(view.getByTestId('stats-analysis-first-group-D'));
  expect(view.getByTestId('stats-analysis-first-group-D').props.accessibilityState).toMatchObject({ selected: true });
  rtl.fireEvent.press(view.getByTestId('stats-analysis-value-score'));
  expect(view.queryByTestId('stats-analysis-first-group-D')).toBeNull();
  expect(view.getByTestId('stats-analysis-first-group-A').props.accessibilityState).toMatchObject({ selected: true });
});

it('runs the same engine from the Hypothesis Analysis tab and opens the dataset in Statistics', () => {
  const dataset = parseCsv();
  const result = resultOf(analyzeTable(datasetToTable(dataset), TWO_SAMPLE));
  const paired = resultOf(analyzeTable(datasetToTable(dataset), PAIRED));
  const rtl = requireRTL();
  const React = require('react');
  const { useHypothesisStore } = require('../../../src/hypothesis/store');
  useHypothesisStore.setState({ dataset });
  const { AnalysisTab } = require('../../../src/hypothesis/ui/AnalysisTab');
  const view = rtl.render(React.createElement(AnalysisTab));
  expect(view.getByTestId('hypothesis-analysis-tab')).toBeTruthy();

  rtl.fireEvent.press(view.getByTestId('hypothesis-analysis-analysis-kind-two-sample'));
  expect(view.getByTestId('hypothesis-analysis-analysis-group-arm').props.accessibilityState).toMatchObject({ selected: true });
  expect(view.getByTestId('hypothesis-analysis-analysis-value-score').props.accessibilityState).toMatchObject({ selected: true });
  rtl.fireEvent.press(view.getByTestId('hypothesis-analysis-analysis-run'));
  expectReportMatches(view, 'hypothesis-analysis', result);

  rtl.fireEvent.press(view.getByTestId('hypothesis-analysis-analysis-kind-paired'));
  rtl.fireEvent.press(view.getByTestId('hypothesis-analysis-analysis-x-pre'));
  rtl.fireEvent.press(view.getByTestId('hypothesis-analysis-analysis-y-post'));
  rtl.fireEvent.press(view.getByTestId('hypothesis-analysis-analysis-run'));
  const pairedPresentation = expectReportMatches(view, 'hypothesis-analysis', paired);
  expect(pairedPresentation.charts.map((chart) => chart.type)).toEqual(['scatter', 'residual']);

  rtl.fireEvent.press(view.getByTestId('hypothesis-analysis-open-statistics'));
  expect(mockNavigate).toHaveBeenCalledWith('Statistics', { dataText: datasetToCsv(dataset) });
});
