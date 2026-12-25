import { fitOls, runRegression } from '../../../src/statistics/fit';
import type { DataTable, RegressionResult } from '../../../src/statistics/types';

const table = (columns: string[], rows: Array<Array<string | number>>): DataTable => ({
  columns,
  rows: rows.map((row) => row.map(String)),
});

const known = table(['x', 'y'], [[1, 2], [2, 4], [3, 5], [4, 4], [5, 5]]);

describe('OLS regression with Householder QR', () => {
  let result: RegressionResult;
  beforeAll(() => { result = fitOls(known, { target: 'y', predictors: ['x'], folds: 0 }); });

  it('fits coefficients, standard errors, intervals, residuals and R squared', () => {
    expect(result.rank).toBe(2);
    expect(result.dfResidual).toBe(3);
    const intercept = result.coefficients[0];
    const slope = result.coefficients[1];
    expect(intercept.name).toBe('(Intercept)');
    expect(intercept.estimate).toBeCloseTo(2.2, 10);
    expect(slope.estimate).toBeCloseTo(0.6, 10);
    expect(intercept.stdError).toBeCloseTo(0.938083152, 7);
    expect(slope.stdError).toBeCloseTo(0.282842712, 7);
    expect(slope.tStatistic).toBeCloseTo(2.121320344, 7);
    expect(slope.pValue).toBeCloseTo(0.124027, 4);
    const critical = 3.182446305;
    expect(slope.ciLower).toBeCloseTo(0.6 - critical * 0.282842712, 6);
    expect(slope.ciUpper).toBeCloseTo(0.6 + critical * 0.282842712, 6);
    expect(result.rSquared).toBeCloseTo(0.6, 10);
    expect(result.adjustedRSquared).toBeCloseTo(1 - 0.4 * 4 / 3, 10);
    expect(result.residualStandardError).toBeCloseTo(Math.sqrt(0.8), 10);
    expect(result.rmse).toBeCloseTo(Math.sqrt(2.4 / 5), 10);
    expect(result.mae).toBeCloseTo((0.8 + 0.6 + 1 + 0.6 + 0.2) / 5, 10);
    expect(result.rows.map((row) => row.fitted)).toEqual([2.8, 3.4, 4, 4.6, 5.2].map((v) => expect.closeTo(v, 10)));
    expect(result.rows.map((row) => row.residual)).toEqual([-0.8, 0.6, 1, -0.6, -0.2].map((v) => expect.closeTo(v, 10)));
  });

  it('computes leverage, standardized residuals, Cook distance and flags', () => {
    expect(result.rows.map((row) => row.leverage)).toEqual([0.6, 0.3, 0.2, 0.3, 0.6].map((v) => expect.closeTo(v, 10)));
    expect(result.rows[0].standardizedResidual).toBeCloseTo(-1.414213562, 7);
    expect(result.rows[2].standardizedResidual).toBeCloseTo(1.25, 7);
    expect(result.rows[0].cooksDistance).toBeCloseTo(1.5, 8);
    expect(result.rows[2].cooksDistance).toBeCloseTo(0.1953125, 8);
    expect(result.rows[0].outlier).toBe(true);
    expect(result.rows[1].outlier).toBe(false);
    expect(result.rows[0].highLeverage).toBe(false);
    expect(result.warnings.some((line) => /flagged for a large residual/.test(line))).toBe(true);
  });

  it('changes standard errors with HC3 robust covariance, but not coefficients', () => {
    const robust = fitOls(known, { target: 'y', predictors: ['x'], folds: 0, robust: true });
    expect(robust.errorType).toBe('HC3');
    expect(robust.coefficients[1].estimate).toBeCloseTo(0.6, 10);
    const leverage = [0.6, 0.3, 0.2, 0.3, 0.6];
    const residuals = [-0.8, 0.6, 1, -0.6, -0.2];
    const xs = [1, 2, 3, 4, 5];
    const bread = [[1.1, -0.3], [-0.3, 0.1]];
    const meat = [[0, 0], [0, 0]];
    for (let i = 0; i < 5; i += 1) {
      const weight = (residuals[i] / (1 - leverage[i])) ** 2;
      const row = [1, xs[i]];
      for (let a = 0; a < 2; a += 1) for (let b = 0; b < 2; b += 1) meat[a][b] += weight * row[a] * row[b];
    }
    const middle = [
      [bread[0][0] * meat[0][0] + bread[0][1] * meat[1][0], bread[0][0] * meat[0][1] + bread[0][1] * meat[1][1]],
      [bread[1][0] * meat[0][0] + bread[1][1] * meat[1][0], bread[1][0] * meat[0][1] + bread[1][1] * meat[1][1]],
    ];
    const cov = [
      [middle[0][0] * bread[0][0] + middle[0][1] * bread[1][0], middle[0][0] * bread[0][1] + middle[0][1] * bread[1][1]],
      [middle[1][0] * bread[0][0] + middle[1][1] * bread[1][0], middle[1][0] * bread[0][1] + middle[1][1] * bread[1][1]],
    ];
    expect(robust.coefficients[0].stdError).toBeCloseTo(Math.sqrt(cov[0][0]), 8);
    expect(robust.coefficients[1].stdError).toBeCloseTo(Math.sqrt(cov[1][1]), 8);
    expect(robust.coefficients[1].stdError).not.toBeCloseTo(result.coefficients[1].stdError as number, 3);
  });

  it('supports confidence levels and the no-intercept model', () => {
    const narrow = fitOls(known, { target: 'y', predictors: ['x'], folds: 0, confidence: 0.9 });
    const wide = fitOls(known, { target: 'y', predictors: ['x'], folds: 0, confidence: 0.99 });
    expect(wide.coefficients[1].ciUpper! - wide.coefficients[1].ciLower!).toBeGreaterThan(narrow.coefficients[1].ciUpper! - narrow.coefficients[1].ciLower!);
    const noIntercept = fitOls(known, { target: 'y', predictors: ['x'], folds: 0, includeIntercept: false });
    expect(noIntercept.coefficients).toHaveLength(1);
    expect(noIntercept.coefficients[0].name).toBe('x');
    expect(noIntercept.rank).toBe(1);
  });
});

describe('edge cases and numerical stability', () => {
  it('handles a perfect linear fit', () => {
    const perfect = fitOls(table(['x', 'y'], [[1, 5], [2, 8], [3, 11], [4, 14], [5, 17]]), { target: 'y', predictors: ['x'], folds: 0 });
    expect(perfect.rSquared).toBeCloseTo(1, 12);
    expect(perfect.adjustedRSquared).toBeCloseTo(1, 12);
    expect(perfect.residualStandardError).toBeLessThan(1e-10);
    expect(perfect.coefficients[0].estimate).toBeCloseTo(2, 9);
    expect(perfect.coefficients[1].estimate).toBeCloseTo(3, 9);
    expect(perfect.coefficients[1].tStatistic).toBeNull();
    expect(perfect.coefficients[1].stdError).toBeLessThan(1e-10);
    expect(perfect.warnings.some((line) => /collinear/.test(line))).toBe(false);
  });

  it('reports rank deficiency and leaves collinear terms out with a warning', () => {
    const collinear = fitOls(table(['x1', 'x2', 'y'], [[1, 2, 5], [2, 4, 8], [3, 6, 11], [4, 8, 14], [5, 10, 17], [6, 12, 20]]), { target: 'y', predictors: ['x1', 'x2'], folds: 0 });
    expect(collinear.rank).toBe(2);
    const aliased = collinear.coefficients.filter((term) => term.aliased);
    expect(aliased).toHaveLength(1);
    expect(aliased[0].estimate).toBe(0);
    expect(aliased[0].stdError).toBeNull();
    expect(aliased[0].ciLower).toBeNull();
    expect(collinear.warnings.some((line) => /rank deficient/.test(line))).toBe(true);
    expect(collinear.rSquared).toBeCloseTo(1, 10);
    expect(collinear.rows[0].fitted).toBeCloseTo(5, 9);
  });

  it('warns about strongly correlated predictors', () => {
    const rows = [[1, 1.01, 4], [2, 1.99, 7], [3, 3.02, 10], [4, 3.98, 13], [5, 5.01, 16], [6, 6.02, 19], [7, 6.97, 22]];
    const correlated = fitOls(table(['a', 'b', 'y'], rows), { target: 'y', predictors: ['a', 'b'], folds: 0 });
    expect(correlated.warnings.some((line) => /strongly correlated/.test(line))).toBe(true);
  });

  it('works with extreme but estimable scale', () => {
    const xs = [1e6 + 1, 1e6 + 2, 1e6 + 3, 1e6 + 4, 1e6 + 5, 1e6 + 6];
    const ys = xs.map((x) => 2 + 3 * (x - 1e6));
    const huge = fitOls(table(['offset', 'y'], xs.map((x, i) => [x, ys[i]])), { target: 'y', predictors: ['offset'], folds: 0 });
    expect(huge.coefficients[1].estimate).toBeCloseTo(3, 7);
    expect(huge.rows[0].fitted).toBeCloseTo(ys[0], 6);
    const tiny = fitOls(table(['x', 'y'], xs.map((_, i) => [(i + 1) * 1e-6, 2 + 3 * (i + 1) * 1e-6])), { target: 'y', predictors: ['x'], folds: 0 });
    expect(tiny.coefficients[1].estimate).toBeCloseTo(3, 6);
    expect(tiny.coefficients[0].estimate).toBeCloseTo(2, 6);
  });

  it('handles missing data with complete rows and mean filling', () => {
    const missing = table(['x', 'y'], [[1, 2], ['', 4], [3, ''], [4, 5], [5, 8]]);
    const complete = fitOls(missing, { target: 'y', predictors: ['x'], folds: 0, missingPolicy: 'complete' });
    expect(complete.nOriginal).toBe(5);
    expect(complete.droppedRows).toBe(2);
    expect(complete.n).toBe(3);
    expect(complete.rows.map((row) => row.sourceIndex)).toEqual([1, 4, 5]);
    expect(complete.warnings.some((line) => /Dropped 2 rows/.test(line))).toBe(true);
    const mean = fitOls(missing, { target: 'y', predictors: ['x'], folds: 0, missingPolicy: 'mean' });
    expect(mean.droppedRows).toBe(1);
    expect(mean.imputed).toEqual({ x: 1 });
    expect(mean.n).toBe(4);
    expect(mean.rows.find((row) => row.sourceIndex === 2)?.inputs[0]).toBeCloseTo((1 + 4 + 5) / 3, 10);
    expect(mean.warnings.some((line) => /Filled missing predictor values/.test(line))).toBe(true);
  });

  it('computes deterministic holdout predictions and cross-validation', () => {
    const withHoldout = fitOls(known, { target: 'y', predictors: ['x'], folds: 0, holdoutPercent: 40 });
    expect(withHoldout.holdout).not.toBeNull();
    expect(withHoldout.holdout?.trainN).toBe(3);
    expect(withHoldout.holdout?.testN).toBe(2);
    expect(withHoldout.holdout?.predictions.map((row) => row.sourceIndex)).toEqual([4, 5]);
    expect(withHoldout.holdout?.predictions[0].predicted).toBeCloseTo(2 / 3 + 1.5 * 4, 9);
    expect(withHoldout.holdout?.predictions[1].predicted).toBeCloseTo(2 / 3 + 1.5 * 5, 9);
    expect(withHoldout.holdout?.rmse).toBeGreaterThan(0);
    const linear = table(['x', 'y'], Array.from({ length: 12 }, (_, i) => [i + 1, 2 + 3 * (i + 1)]));
    const cv = fitOls(linear, { target: 'y', predictors: ['x'], folds: 5 });
    expect(cv.crossValidation?.folds).toBe(5);
    expect(cv.crossValidation?.predictions).toHaveLength(12);
    expect(cv.crossValidation?.rmse).toBeLessThan(1e-8);
    expect(cv.crossValidation?.rSquared).toBeCloseTo(1, 8);
    const tooSmall = fitOls(table(['x', 'y'], [[1, 2], [2, 4], [3, 5]]), { target: 'y', predictors: ['x'], folds: 5 });
    expect(tooSmall.crossValidation).toBeNull();
    expect(tooSmall.warnings.some((line) => /Not enough rows for 5-fold/.test(line))).toBe(true);
    const noCv = fitOls(known, { target: 'y', predictors: ['x'], folds: 0 });
    expect(noCv.crossValidation).toBeNull();
  });

  it('fills holdout and cross-validation missing cells from training rows only (EDGE-02)', () => {
    // 6 rows with 34% holdout: 4 training rows, 2 tail test rows. If the huge test x values leaked into the mean,
    // the missing training x would be filled with thousands and the held-out prediction would be far from 2*x.
    const leaky = table(['x', 'y'], [[1, 2], ['', 4], [3, 6], [4, 8], [10000, 20002], [20000, 40002]]);
    const fit = fitOls(leaky, { target: 'y', predictors: ['x'], folds: 0, holdoutPercent: 34, missingPolicy: 'mean' });
    expect(fit.holdout?.trainN).toBe(4);
    expect(fit.holdout?.testN).toBe(2);
    expect(fit.holdout?.predictions.map((row) => row.sourceIndex)).toEqual([5, 6]);
    expect(fit.holdout?.predictions[0].predicted).toBeCloseTo(20000 - 1 / 3, 4);
    expect(fit.holdout?.predictions[1].predicted).toBeCloseTo(40000 - 1 / 3, 4);
    expect(fit.warnings.some((line) => /training rows only/.test(line))).toBe(true);
  });

  it('supports fixed-seed random holdout rows and excludes missing targets before splitting', () => {
    const linear = table(['x', 'y'], Array.from({ length: 12 }, (_, i) => [i + 1, 2 + 3 * (i + 1)]));
    const run = (seed: number) => fitOls(linear, { target: 'y', predictors: ['x'], folds: 0, holdoutPercent: 25, holdoutMode: 'random', seed });
    const first = run(42);
    const again = run(42);
    expect(first.holdout?.mode).toBe('random');
    expect(first.holdout?.seed).toBe(42);
    expect(first.holdout?.predictions).toHaveLength(3);
    expect(first.holdout?.predictions.map((row) => row.sourceIndex)).toEqual(again.holdout?.predictions.map((row) => row.sourceIndex));
    expect(new Set(first.holdout?.predictions.map((row) => row.sourceIndex)).size).toBe(3);
    expect(first.holdout?.predictions.map((row) => row.sourceIndex)).not.toEqual([10, 11, 12]);
    expect(first.warnings.some((line) => /fixed-seed random shuffle \(seed 42\)/.test(line))).toBe(true);
    const cv = fitOls(linear, { target: 'y', predictors: ['x'], folds: 5, holdoutMode: 'random', seed: 7 });
    expect(cv.crossValidation?.predictions).toHaveLength(12);
    expect(cv.crossValidation?.rmse).toBeLessThan(1e-8);
    expect(cv.warnings.some((line) => /fixed-seed random row order \(seed 7\)/.test(line))).toBe(true);
    expect(cv.interpretation.join('\n')).toMatch(/fixed-seed random order \(seed 7\)/);

    const withMissingTarget = table(['x', 'y'], [[1, 2], [2, 4], [3, 6], [4, 8], [5, 10], [6, 12], [7, '']]);
    const missing = fitOls(withMissingTarget, { target: 'y', predictors: ['x'], folds: 0, holdoutPercent: 34, missingPolicy: 'mean' });
    expect(missing.droppedRows).toBe(1);
    expect(missing.holdout?.trainN).toBe(4);
    expect(missing.holdout?.predictions.map((row) => row.sourceIndex)).toEqual([5, 6]);
    expect(missing.warnings.some((line) => /missing target value are excluded before/.test(line))).toBe(true);
  });

  it('discloses weak spots in the plain-English interpretation (F27)', () => {
    const text = fitOls(known, { target: 'y', predictors: ['x'], folds: 0 }).interpretation.join('\n');
    expect(text).toContain('one unit of its pasted column');
    expect(text).toContain('not proof that changing a predictor causes');
    expect(text).toContain('A small p-value does not mean the effect is large');
    expect(text).toContain('Do not add or remove predictors only to raise R²');
    expect(text).toContain('With only 5 rows');
    const correlatedRows = [[1, 1.01, 4], [2, 1.99, 7], [3, 3.02, 10], [4, 3.98, 13], [5, 5.01, 16], [6, 6.02, 19], [7, 6.97, 22], [8, 8.01, 25], [9, 9.0, 28], [10, 10.02, 31]];
    const correlated = fitOls(table(['a', 'b', 'y'], correlatedRows), { target: 'y', predictors: ['a', 'b'], folds: 0 });
    expect(correlated.interpretation.join('\n')).toContain('Interpret them together');
    expect(correlated.warnings.join('\n')).not.toMatch(/improve R/i);
  });

  it('returns readable errors for bad input', () => {
    expect(runRegression(known, { target: 'missing', predictors: ['x'] })).toEqual({ ok: false, error: 'The target column "missing" is not in the table.' });
    expect(runRegression(known, { target: 'y', predictors: [] }).ok).toBe(false);
    expect(runRegression(known, { target: 'y', predictors: ['y'] }).ok).toBe(false);
    expect(runRegression(table(['x', 'y'], [[1, 2], ['abc', 3]]), { target: 'y', predictors: ['x'] })).toEqual({ ok: false, error: 'Row 2, column "x": "abc" is not a number.' });
    expect(runRegression(known, { target: 'y', predictors: ['x'], confidence: 1.2 }).ok).toBe(false);
    expect(runRegression(known, { target: 'y', predictors: ['x'], folds: 1 }).ok).toBe(false);
    expect(runRegression(known, { target: 'y', predictors: ['x'], holdoutPercent: 90 }).ok).toBe(false);
    expect(runRegression(table(['x', 'y'], [[1, 2], [2, 4]]), { target: 'y', predictors: ['x'] }).ok).toBe(false);
    expect(runRegression(table(['x', 'y'], Array.from({ length: 5 }, (_, i) => [i + 1, 2 * (i + 1)])), { target: 'y', predictors: ['x'], holdoutPercent: 80 }).ok).toBe(false);
    expect(runRegression(table(['x', 'y'], [['', 2], ['', 3]]), { target: 'y', predictors: ['x'], missingPolicy: 'mean' }).ok).toBe(false);
  });

  it('builds chart data and plain-English interpretation anchored to numbers', () => {
    const local = fitOls(known, { target: 'y', predictors: ['x'], folds: 0 });
    expect(local.charts.actualVsFitted).toHaveLength(5);
    expect(local.charts.residualsVsFitted[0]).toEqual({ x: expect.closeTo(2.8, 10), y: expect.closeTo(-0.8, 10) });
    expect(local.charts.residualsVsIndex[4]).toEqual({ x: 5, y: expect.closeTo(-0.2, 10) });
    const text = local.interpretation.join('\n');
    expect(text).toContain('R² = 0.6');
    expect(text).toContain('adjusted R² = 0.4667');
    expect(text).toContain('For each 1-unit higher x');
    expect(text).toContain('associated on average with an increase of 0.6');
    expect(text).toContain('95% CI');
    expect(text).toContain('holding the other predictors fixed');
    expect(text).toContain('Residual standard error: 0.8944 on 3 degrees of freedom');
    expect(text).toContain('classical OLS');
    expect(text).toContain('row 1');
    const robust = fitOls(known, { target: 'y', predictors: ['x'], folds: 0, robust: true });
    expect(robust.interpretation.join('\n')).toContain('HC3');
    const collinear = fitOls(table(['x1', 'x2', 'y'], [[1, 2, 5], [2, 4, 8], [3, 6, 11], [4, 8, 14], [5, 10, 17], [6, 12, 20]]), { target: 'y', predictors: ['x1', 'x2'], folds: 0 });
    expect(collinear.interpretation.join('\n')).toContain('could not be estimated');
  });
});
