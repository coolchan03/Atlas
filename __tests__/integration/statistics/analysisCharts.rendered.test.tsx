/**
 * Rendered checks for the shared analysis charts and report (audit A09): every chart type, interactive point
 * selection, confidence intervals, fit labels, empty data and accessible 48dp controls.
 */
import { requireRTL } from '../../harness/nativeBoundary';
import { analyzeAnova, analyzeCorrelation, analyzeDescriptive } from '../../../src/statistics/analysis';
import { buildAnalysisPresentation } from '../../../src/statistics/presentation';
import type { AnalysisChart, AnalysisResult } from '../../../src/statistics/analysisTypes';

function ok(outcome: { ok: true; result: AnalysisResult } | { ok: false; error: string }): AnalysisResult {
  if (!outcome.ok) throw new Error(outcome.error);
  return outcome.result;
}

const correlation = () => ok(analyzeCorrelation({
  x: [1, 2, 3, 4, 5, 6, 7, 8],
  y: [2.1, 3.8, 6.2, 7.9, 10.1, 12.2, 14.0, 16.1],
  xName: 'hours',
  yName: 'score',
}));

function renderChart(chart: AnalysisChart) {
  const rtl = requireRTL();
  const React = require('react');
  const { AnalysisChartView } = require('../../../src/components/AnalysisChart');
  return { rtl, view: rtl.render(React.createElement(AnalysisChartView, { chart })) };
}

function renderReport(result: AnalysisResult, prefix = 'stats') {
  const rtl = requireRTL();
  const React = require('react');
  const { AnalysisReport } = require('../../../src/components/AnalysisReport');
  const presentation = buildAnalysisPresentation(result);
  const view = rtl.render(React.createElement(AnalysisReport, { presentation, testIDPrefix: prefix }));
  return { rtl, view, presentation };
}

function touchSize(node: { props: { style?: unknown } }): { width?: number; height?: number; minHeight?: number } {
  const { StyleSheet } = require('react-native');
  return StyleSheet.flatten(node.props.style as never) as { width?: number; height?: number; minHeight?: number };
}

describe('shared analysis report', () => {
  it('renders correlation metrics, assumptions, warnings, a scatter chart with fit/CI band and residuals', () => {
    const result = correlation();
    const { view, presentation } = renderReport(result);
    expect(view.getByTestId('stats-analysis-report')).toBeTruthy();
    expect(view.getByTestId('stats-analysis-title').props.children).toBe('Pearson correlation');
    expect(view.getByTestId('stats-analysis-summary').props.children).toMatch(/Correlation of hours with score across 8 complete pairs/);
    expect(view.getByTestId('stats-analysis-decision').props.children).toMatch(/correlation is/);
    expect(view.getByTestId('stats-analysis-metric-0').props.children).toBe(presentation.metrics[0].value);
    expect(view.getByText('p-value')).toBeTruthy();
    expect(view.getByText('R squared')).toBeTruthy();
    expect(view.getByTestId('stats-analysis-assumptions')).toBeTruthy();
    expect(view.getByTestId('stats-analysis-assumptions-0').props.children).toMatch(/Pearson correlation measures/);
    expect(view.getByTestId('stats-analysis-warnings')).toBeTruthy();
    expect(view.getByTestId('stats-analysis-warnings-0').props.children).toMatch(/Only 8 complete pairs/);
    expect(view.getByTestId('stats-analysis-interpretation')).toBeTruthy();
    expect(view.getByTestId('stats-analysis-interpretation-2').props.children).toMatch(/does not prove.*cause/);
    expect(view.getByTestId('stats-analysis-correlation-scatter')).toBeTruthy();
    expect(view.getByTestId('analysis-correlation-scatter-band')).toBeTruthy();
    expect(view.getByTestId('analysis-correlation-scatter-fit')).toBeTruthy();
    expect(view.getByTestId('analysis-correlation-scatter-fit-label').props.children).toMatch(/^Fit line: y = /);
    expect(view.getByTestId('analysis-correlation-residuals-reference')).toBeTruthy();
  });

  it('shows descriptive time series and hides the warnings card when there are no warnings', () => {
    const result = ok(analyzeDescriptive({
      groups: [{ name: 'systolic', values: [118, 120, 122, 121, 119, 123, 125, 124, 122, 120, 119, 121] }],
    }));
    const { view, presentation } = renderReport(result);
    expect(presentation.warnings).toEqual([]);
    expect(view.queryByTestId('stats-analysis-warnings')).toBeNull();
    expect(view.getByTestId('stats-analysis-title').props.children).toBe('Descriptive statistics');
    expect(view.getByTestId('analysis-describe-series-line')).toBeTruthy();
    expect(view.getByTestId('analysis-describe-series-plot').props.accessibilityLabel).toMatch(/12 points/);
    expect(view.queryByTestId('stats-analysis-describe-series-fit-label')).toBeNull();
  });
});

describe('interactive analysis charts', () => {
  it('reads scatter points with the previous and next buttons, plot press and 48dp controls', () => {
    const chart = correlation().charts[0];
    const { rtl, view } = renderChart(chart);
    const plot = view.getByTestId('analysis-correlation-scatter-plot');
    expect(plot.props.accessibilityLabel).toMatch(/8 points/);
    expect(plot.props.accessibilityRole).toBe('button');
    expect(view.getByTestId('analysis-correlation-scatter-band')).toBeTruthy();
    expect(view.getByTestId('analysis-correlation-scatter-fit')).toBeTruthy();
    expect(view.getByTestId('analysis-correlation-scatter-fit-label').props.children).toMatch(/Fit line/);
    expect(view.getByTestId('analysis-correlation-scatter-readout').props.children).toMatch(/Tap the plot or use the arrows to read one of 8 points/);

    const next = view.getByTestId('analysis-correlation-scatter-next');
    const prev = view.getByTestId('analysis-correlation-scatter-prev');
    expect(touchSize(next).width).toBeGreaterThanOrEqual(48);
    expect(touchSize(next).height).toBeGreaterThanOrEqual(48);
    expect(touchSize(prev).width).toBeGreaterThanOrEqual(48);
    expect(touchSize(prev).height).toBeGreaterThanOrEqual(48);

    rtl.fireEvent.press(next);
    expect(view.getByTestId('analysis-correlation-scatter-readout').props.children).toMatch(/Point 1 of 8: hours: 1, score: 2\.1/);
    expect(view.getByTestId('analysis-correlation-scatter-point-0')).toBeTruthy();
    rtl.fireEvent.press(next);
    expect(view.getByTestId('analysis-correlation-scatter-readout').props.children).toMatch(/Point 2 of 8: hours: 2, score: 3\.8/);
    rtl.fireEvent.press(prev);
    expect(view.getByTestId('analysis-correlation-scatter-readout').props.children).toMatch(/Point 1 of 8/);

    rtl.fireEvent.press(plot, { nativeEvent: { locationX: 30, locationY: 160 } });
    const readout = String(view.getByTestId('analysis-correlation-scatter-readout').props.children);
    expect(readout).toMatch(/^Point \d+ of 8: hours: \d+(\.\d+)?, score: \d+(\.\d+)?/);
  });

  it('renders an interval chart and lets the reader select a row with a 48dp target', () => {
    const result = ok(analyzeAnova({
      groups: [
        { name: 'A', values: [1, 2, 3, 4, 5, 6] },
        { name: 'B', values: [4, 5, 6, 7, 8, 9] },
        { name: 'C', values: [10, 11, 12, 13, 14, 15] },
      ],
    }));
    const chart = result.charts[0];
    expect(chart.type).toBe('interval');
    const { rtl, view } = renderChart(chart);
    const row = view.getByTestId('analysis-anova-interval-interval-1');
    expect(row.props.accessibilityLabel).toMatch(/B: estimate/);
    expect(row.props.accessibilityState).toMatchObject({ selected: false });
    expect(touchSize(row).minHeight).toBeGreaterThanOrEqual(48);
    rtl.fireEvent.press(row);
    expect(row.props.accessibilityState).toMatchObject({ selected: true });
    expect(view.getByTestId('analysis-anova-interval-readout').props.children).toMatch(/B: .* to .*\./);
    expect(view.getByText('Tap a row to read it.')).toBeTruthy();
  });

  it('shows a disabled empty state for a chart with no points', () => {
    const chart: AnalysisChart = {
      type: 'scatter', testID: 'empty-scatter', title: 'Empty scatter',
      xLabel: 'x', yLabel: 'y', points: [], fitLine: [], fitLabel: 'No fit line available',
    };
    const { view } = renderChart(chart);
    expect(view.getByTestId('empty-scatter-plot').props.accessibilityLabel).toMatch(/Empty scatter\. 0 points/);
    expect(view.getByTestId('empty-scatter-readout').props.children).toMatch(/0 points/);
    expect(view.getByTestId('empty-scatter-next').props.accessibilityState).toMatchObject({ disabled: true });
    expect(view.getByTestId('empty-scatter-prev').props.accessibilityState).toMatchObject({ disabled: true });
    expect(view.getByTestId('empty-scatter-fit-label').props.children).toBe('No fit line available');
  });
});
