/** Unit checks for the shared analysis workflows, table extraction and presentation model. */
import { analyzeAnova, analyzeCorrelation, analyzeDescriptive, analyzePaired, analyzeTwoSample } from '../../../src/statistics/analysis';
import { analyzeTable } from '../../../src/statistics/analysisTable';
import { buildAnalysisPresentation, formatPValue } from '../../../src/statistics/presentation';
import type { AnalysisResult } from '../../../src/statistics/analysisTypes';
import type { DataTable } from '../../../src/statistics/types';

const table = (columns: string[], rows: Array<Array<string | number>>): DataTable => ({
  columns, rows: rows.map((row) => row.map(String)),
});

const okResult = (outcome: { ok: true; result: AnalysisResult } | { ok: false; error: string }): AnalysisResult => {
  if (!outcome.ok) throw new Error(outcome.error);
  return outcome.result;
};

describe('shared analysis engine', () => {
  it('summarizes multiple groups with confidence intervals and no significance claim', () => {
    const result = okResult(analyzeDescriptive({
      groups: [{ name: 'A', values: [1, 2, 3, 4] }, { name: 'B', values: [5, 6, 7, 8, 9] }], confidence: 0.9,
    }));
    expect(result.groups.map((group) => group.n)).toEqual([4, 5]);
    expect(result.statistic).toBeNull();
    expect(result.decision).toMatch(/No test was run/);
    expect(result.charts[0].type).toBe('interval');
    expect(result.interpretation.join(' ')).toMatch(/90% CI/);
  });

  it('auto-selects Welch when variances clearly differ and records the justification', () => {
    const outcome = analyzeTwoSample({
      first: { name: 'Low spread', values: [1, 2, 3, 4, 5] },
      second: { name: 'Wide spread', values: [10, 20, 30, 40, 50, 60, 70] },
      variance: 'auto',
    });
    const result = okResult(outcome);
    expect(result.statistic?.label).toBe('Welch t-test');
    expect(result.assumptions.join(' ')).toMatch(/Levene test/);
    expect(result.interpretation.join(' ')).toMatch(/Welch was used/);
    const forced = okResult(analyzeTwoSample({
      first: { name: 'Low spread', values: [1, 2, 3, 4, 5] },
      second: { name: 'Wide spread', values: [10, 20, 30, 40, 50, 60, 70] },
      variance: 'classic',
    }));
    expect(forced.statistic?.label).toBe('Student two-sample t-test');
    expect(forced.warnings.join(' ')).toMatch(/Welch t-test is usually safer/);
  });

  it('reports paired scatter, difference chart and positive direction', () => {
    const result = okResult(analyzePaired({
      before: { name: 'pre', values: [10, 12, 14, 16, 18] }, after: { name: 'post', values: [11, 14, 15, 19, 20] },
    }));
    expect(result.statistic!.estimate).toBeCloseTo(1.8, 8);
    expect(result.statistic!.statistic).toBeGreaterThan(0);
    expect(result.statistic!.df).toBe(4);
    expect(result.charts.map((chart) => chart.type)).toEqual(['scatter', 'residual']);
    expect(result.charts[1].testID).toBe('analysis-paired-differences');
    const scatter = result.charts[0];
    expect(scatter.type === 'scatter' && scatter.fitLine?.[0]).toEqual({ x: 10, y: 10 });
  });

  it('flags small samples and handles forced and automatic ANOVA choices', () => {
    const groups = [
      { name: 'A', values: [1, 2, 3, 4] }, { name: 'B', values: [2, 4, 6, 8] }, { name: 'C', values: [10, 12, 14, 16] },
    ];
    const auto = okResult(analyzeAnova({ groups }));
    expect(auto.testName).toBe('One-way ANOVA');
    expect(auto.warnings.join(' ')).toMatch(/only 4 values/);
    expect(auto.charts[0].type).toBe('interval');
    const welch = okResult(analyzeAnova({ groups, variance: 'welch' }));
    expect(welch.testName).toBe('Welch one-way ANOVA');
    expect(welch.metrics.map((metric) => metric.label)).toEqual(expect.arrayContaining(['Classic F', 'Welch F', 'Eta squared']));
    const zeroSpread = okResult(analyzeAnova({ groups: [{ name: 'A', values: [1, 1, 1] }, { name: 'B', values: [2, 2, 2] }], variance: 'welch' }));
    expect(zeroSpread.testName).toBe('One-way ANOVA');
    expect(zeroSpread.warnings.join(' ')).toMatch(/Welch ANOVA needs variation/);
  });

  it('rejects invalid inputs with clear errors', () => {
    expect(analyzeDescriptive({ groups: [] })).toMatchObject({ ok: false, error: /at least one numeric/ });
    expect(analyzeDescriptive({ groups: [{ name: 'A', values: [1] }], confidence: 0.2 })).toMatchObject({ ok: false, error: /Confidence/ });
    expect(analyzeTwoSample({ first: { name: 'A', values: [1] }, second: { name: 'B', values: [2, 3] } })).toMatchObject({ ok: false, error: /at least two/ });
    expect(analyzePaired({ before: { name: 'A', values: [1, 2] }, after: { name: 'B', values: [1] } })).toMatchObject({ ok: false, error: /same number of rows/ });
    expect(analyzeCorrelation({ x: [1, 1, 1], y: [1, 2, 3], xName: 'x', yName: 'y' })).toMatchObject({ ok: false, error: /no variation/ });
    expect(analyzeAnova({ groups: [{ name: 'A', values: [1, 2] }, { name: 'B', values: [3] }] })).toMatchObject({ ok: false, error: /at least two numeric/ });
  });

  it('turns table columns into analyses, drops missing rows and reports bad cells', () => {
    const data = table(['group', 'value', 'before', 'after'], [
      ['A', 1, 2, 3], ['A', 'NA', 4, 5], ['B', 4, 6, 'NA'], ['A', 3, 8, 9], ['B', 6, 10, 12], ['B', 8, 12, 15], ['A', 2, '', 4], ['B', 10, 14, 16],
    ]);
    const bad = table(['a', 'b'], [['1', '2'], ['3', 'oops']]);
    const anova = okResult(analyzeTable(data, { kind: 'anova', groupColumn: 'group', valueColumn: 'value' }));
    expect(anova.groups.map((group) => group.n)).toEqual([3, 4]);
    expect(anova.warnings.join(' ')).toMatch(/1 row was left out/);
    const describe = okResult(analyzeTable(data, { kind: 'descriptive', columns: ['value', 'after'] }));
    expect(describe.groups[0].n).toBe(7);
    expect(describe.warnings.join(' ')).toMatch(/2 rows were left out/);
    const paired = okResult(analyzeTable(data, { kind: 'paired', xColumn: 'before', yColumn: 'after' }));
    expect(paired.statistic!.df).toBe(5);
    expect(paired.warnings.join(' ')).toMatch(/2 rows were left out/);
    expect(analyzeTable(data, { kind: 'paired', xColumn: 'before', yColumn: 'before' })).toMatchObject({ ok: false, error: /two different/ });
    expect(analyzeTable(bad, { kind: 'correlation', xColumn: 'a', yColumn: 'b' })).toMatchObject({ ok: false, error: /Row 2, column "b"/ });
    expect(analyzeTable(data, { kind: 'two-sample', groupColumn: 'group', valueColumn: 'value', firstGroup: 'A', secondGroup: 'Z' })).toMatchObject({ ok: false, error: /two group values/ });
    expect(analyzeTable(table(['x'], [[1]]), { kind: 'two-sample', groupColumn: 'x', valueColumn: 'x' })).toMatchObject({ ok: false, error: /at least two non-empty groups/ });
    expect(analyzeTable(table([], []), { kind: 'descriptive' })).toMatchObject({ ok: false, error: /no data rows/ });
  });

  it('compares exactly two selected groups from a three-group column', () => {
    const data = table(['arm', 'score'], [['a', 1], ['a', 2], ['a', 3], ['b', 5], ['b', 6], ['b', 7], ['c', 9], ['c', 10], ['c', 11]]);
    expect(analyzeTable(data, { kind: 'two-sample', groupColumn: 'arm', valueColumn: 'score' })).toMatchObject({ ok: false, error: /more than two groups/ });
    const chosen = okResult(analyzeTable(data, { kind: 'two-sample', groupColumn: 'arm', valueColumn: 'score', firstGroup: 'c', secondGroup: 'a' }));
    expect(chosen.statistic!.estimate).toBeCloseTo(8, 8);
    expect(chosen.summary).toMatch(/score across arm/);
    expect(chosen.interpretation.join(' ')).toMatch(/c.*a/);
  });
});

describe('shared presentation model', () => {
  it('formats every analysis result into one view model with charts and test ids', () => {
    const result = okResult(analyzeCorrelation({ x: [1, 2, 3, 4, 5, 6], y: [2, 4, 5, 7, 8, 10], xName: 'hours', yName: 'score' }));
    const view = buildAnalysisPresentation(result);
    expect(view.testID).toBe('analysis-correlation');
    expect(view.title).toBe('Pearson correlation');
    expect(view.statisticLabel).toBe('Pearson r');
    expect(view.pValue).toBe(formatPValue(result.statistic!.pValue));
    expect(view.estimate).not.toBeNull();
    expect(view.interval).toMatch(/95% interval/);
    expect(view.effect).toMatch(/R squared/);
    expect(view.metrics.map((metric) => metric.label)).toEqual(expect.arrayContaining(['Statistic', 'Degrees of freedom', 'p-value', 'R squared']));
    expect(view.charts).toHaveLength(2);
    expect(view.assumptions.length).toBeGreaterThan(0);
    expect(view.interpretation.join(' ')).toMatch(/does not prove.*causes/);
  });

  it('keeps very small p-values readable and never turns them into zero', () => {
    expect(formatPValue(0.00001)).toBe('< 0.0001');
    expect(formatPValue(0.042)).toBe('0.042');
    expect(formatPValue(Number.NaN)).toBe('not available');
  });

  it('handles tests without a statistic or effect', () => {
    const result = okResult(analyzeDescriptive({ groups: [{ name: 'score', values: [1, 2, 3] }] }));
    const view = buildAnalysisPresentation(result);
    expect(view.statisticLabel).toBeNull();
    expect(view.pValue).toBeNull();
    expect(view.effect).toBeNull();
    expect(view.groups).toHaveLength(1);
    expect(view.charts[0].type).toBe('timeSeries');
  });
});
