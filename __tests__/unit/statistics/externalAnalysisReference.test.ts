/**
 * Independent reference checks for the shared analysis engine (audit A09 / DATA-01 / DATA-02).
 * The fixture comes from scripts/statistics-analysis-reference.py, which uses only the Python standard
 * library in this workspace and cross-checks two published R results before writing. The app engine must
 * agree with every reference value within numerical tolerance.
 */
import fs from 'fs';
import path from 'path';
import { analyzeAnova, analyzeCorrelation, analyzeDescriptive, analyzePaired, analyzeTwoSample } from '../../../src/statistics/analysis';

interface Reference {
  meta: { generatedBy: string; method: string; referenceNote: string; crossChecks: Array<{ name: string; expected: Record<string, number> }> };
  cases: Record<string, { input: Record<string, unknown>; expected: Record<string, any> }>;
}

const reference = JSON.parse(fs.readFileSync(path.join(__dirname, '../../fixtures/statistics/analysis-reference.json'), 'utf8')) as Reference;

function expectClose(actual: unknown, expected: number, label: string): void {
  expect(typeof actual).toBe('number');
  const value = actual as number;
  const tolerance = 1e-6 * Math.max(1, Math.abs(expected));
  if (!Number.isFinite(value) || Math.abs(value - expected) > tolerance) {
    throw new Error(`${label}: expected ${expected}, got ${value} (tolerance ${tolerance})`);
  }
}

function ok(outcome: ReturnType<typeof analyzeTwoSample>) {
  if (!outcome.ok) throw new Error(`Analysis failed: ${outcome.error}`);
  return outcome.result;
}

describe('independent analysis reference fixture', () => {
  it('documents its generator, method and published R cross-checks', () => {
    expect(reference.meta.generatedBy).toBe('scripts/statistics-analysis-reference.py');
    expect(reference.meta.method).toMatch(/Simpson integration/);
    expect(reference.meta.referenceNote).toMatch(/R cross-checks/);
    expect(reference.meta.crossChecks.map((item) => item.name)).toEqual(expect.arrayContaining(['R sleep paired t', 'R PlantGrowth ANOVA']));
  });

  it('matches reference descriptive statistics', () => {
    const item = reference.cases.descriptive;
    const result = ok(analyzeDescriptive({
      groups: [{ name: String(item.input.name), values: item.input.values as number[] }],
      confidence: Number(item.input.confidence),
    }));
    const group = result.groups[0];
    for (const key of ['mean', 'sd', 'se', 'ciLower', 'ciUpper', 'min', 'q1', 'median', 'q3', 'max'] as const) {
      expectClose(group[key], item.expected[key], `descriptive.${key}`);
    }
    expect(group.n).toBe(item.expected.n);
    expect(result.statistic).toBeNull();
  });

  it('matches Student, auto and Welch two-sample t-test references', () => {
    for (const key of ['two_sample_student', 'two_sample_auto', 'two_sample_welch']) {
      const item = reference.cases[key];
      const result = ok(analyzeTwoSample({
        first: { name: 'Group A', values: item.input.groupA as number[] },
        second: { name: 'Group B', values: item.input.groupB as number[] },
        confidence: Number(item.input.confidence),
        variance: item.input.variance as 'auto' | 'classic' | 'welch',
      }));
      const stat = result.statistic!;
      expectClose(stat.statistic, item.expected.statistic, `${key}.statistic`);
      expectClose(stat.df as number, item.expected.df, `${key}.df`);
      expectClose(stat.pValue, item.expected.pValue, `${key}.pValue`);
      expectClose(stat.estimate, item.expected.difference, `${key}.difference`);
      expectClose(stat.ciLower, item.expected.ciLower, `${key}.ciLower`);
      expectClose(stat.ciUpper, item.expected.ciUpper, `${key}.ciUpper`);
      expectClose(result.effect!.value, item.expected.cohensD, `${key}.cohensD`);
      const levene = result.metrics.find((metric) => metric.label === 'Levene p-value');
      expectClose(levene?.numeric, item.expected.levenePValue, `${key}.leveneP`);
      expect(result.assumptions.join(' ')).toMatch(/Levene test/);
    }
    expect(ok(analyzeTwoSample({
      first: { name: 'Group A', values: reference.cases.two_sample_auto.input.groupA as number[] },
      second: { name: 'Group B', values: reference.cases.two_sample_auto.input.groupB as number[] },
    })).statistic?.label).toBe('Student two-sample t-test');
  });

  it('matches the published R sleep paired t reference', () => {
    const item = reference.cases.paired_sleep;
    const result = ok(analyzePaired({
      before: { name: 'before', values: item.input.before as number[] },
      after: { name: 'after', values: item.input.after as number[] },
      confidence: Number(item.input.confidence),
    }));
    const stat = result.statistic!;
    expectClose(stat.statistic, item.expected.statistic, 'paired.statistic');
    expect(stat.df).toBe(item.expected.df);
    expectClose(stat.pValue, item.expected.pValue, 'paired.pValue');
    expectClose(stat.estimate, item.expected.meanDifference, 'paired.meanDifference');
    expectClose(stat.ciLower, item.expected.ciLower, 'paired.ciLower');
    expectClose(stat.ciUpper, item.expected.ciUpper, 'paired.ciUpper');
    expectClose(result.effect!.value, item.expected.cohensDz, 'paired.cohensDz');
    // The published R t uses before minus after, so its sign is opposite to after minus before.
    expect(Math.abs(item.expected.statistic - 4.062128)).toBeLessThan(2e-4);
    expect(Math.abs(item.expected.pValue - 0.002833)).toBeLessThan(2e-5);
  });

  it('matches Pearson and Spearman correlation references, including fit and CI band', () => {
    const pearsonItem = reference.cases.correlation_pearson;
    const pearson = ok(analyzeCorrelation({
      x: pearsonItem.input.x as number[], y: pearsonItem.input.y as number[],
      xName: 'x', yName: 'y', method: 'pearson', confidence: Number(pearsonItem.input.confidence),
    }));
    const pStat = pearson.statistic!;
    expectClose(pStat.statistic, pearsonItem.expected.statistic, 'pearson.r');
    expectClose(pStat.df as number, pearsonItem.expected.df, 'pearson.df');
    expectClose(pStat.pValue, pearsonItem.expected.pValue, 'pearson.p');
    expectClose(pStat.ciLower, pearsonItem.expected.ciLower, 'pearson.ciLower');
    expectClose(pStat.ciUpper, pearsonItem.expected.ciUpper, 'pearson.ciUpper');
    const scatter = pearson.charts.find((chart) => chart.testID === 'analysis-correlation-scatter');
    expect(scatter && 'fitLine' in scatter && scatter.fitLine).toBeTruthy();
    if (scatter && 'fitLine' in scatter && scatter.fitLine) {
      const slope = (scatter.fitLine[1].y - scatter.fitLine[0].y) / (scatter.fitLine[1].x - scatter.fitLine[0].x);
      const intercept = scatter.fitLine[0].y - slope * scatter.fitLine[0].x;
      expectClose(slope, pearsonItem.expected.slope, 'pearson.slope');
      expectClose(intercept, pearsonItem.expected.intercept, 'pearson.intercept');
      expect(scatter.band?.length).toBeGreaterThan(2);
    }

    const spearmanItem = reference.cases.correlation_spearman;
    const spearman = ok(analyzeCorrelation({
      x: spearmanItem.input.x as number[], y: spearmanItem.input.y as number[],
      xName: 'x', yName: 'y', method: 'spearman', confidence: Number(spearmanItem.input.confidence),
    }));
    expectClose(spearman.statistic!.statistic, spearmanItem.expected.statistic, 'spearman.rho');
    expectClose(spearman.statistic!.df as number, spearmanItem.expected.df, 'spearman.df');
    expectClose(spearman.statistic!.pValue, spearmanItem.expected.pValue, 'spearman.p');
    expect(spearman.effect!.value).toBeCloseTo(spearmanItem.expected.statistic ** 2, 8);
  });

  it('matches classic PlantGrowth ANOVA and Welch ANOVA references', () => {
    const classicItem = reference.cases.anova_plant_growth;
    const groups = (classicItem.input.groups as number[][]).map((values, index) => ({ name: (classicItem.input.names as string[])[index], values }));
    const classic = ok(analyzeAnova({ groups, confidence: Number(classicItem.input.confidence), variance: 'classic' }));
    const stat = classic.statistic!;
    expectClose(stat.statistic, classicItem.expected.statistic, 'anova.F');
    expect(stat.df).toEqual([classicItem.expected.df1, classicItem.expected.df2]);
    expectClose(stat.pValue, classicItem.expected.pValue, 'anova.p');
    expectClose(classic.effect!.value, classicItem.expected.etaSquared, 'anova.etaSquared');
    expectClose(classic.metrics.find((metric) => metric.label === 'Levene p-value')?.numeric, classicItem.expected.levenePValue, 'anova.leveneP');
    expectClose(classic.metrics.find((metric) => metric.label === 'Classic F')?.numeric, classicItem.expected.statistic, 'anova.classicF');
    expect(Math.abs(classicItem.expected.statistic - 4.846)).toBeLessThan(0.01);
    expect(Math.abs(classicItem.expected.pValue - 0.01591)).toBeLessThan(0.0002);

    const welchItem = reference.cases.anova_welch_unequal;
    const welchGroups = (welchItem.input.groups as number[][]).map((values, index) => ({ name: (welchItem.input.names as string[])[index], values }));
    const welch = ok(analyzeAnova({ groups: welchGroups, confidence: Number(welchItem.input.confidence), variance: 'welch' }));
    expectClose(welch.statistic!.statistic, welchItem.expected.welchF, 'welch.F');
    expect((welch.statistic!.df as [number, number])[0]).toBe(welchItem.expected.welchDf1);
    expectClose((welch.statistic!.df as [number, number])[1], welchItem.expected.welchDf2, 'welch.df2');
    expectClose(welch.statistic!.pValue, welchItem.expected.welchPValue, 'welch.p');
    expect(welch.testName).toBe('Welch one-way ANOVA');
  });
});
