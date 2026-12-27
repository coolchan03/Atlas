/** Hypothesis Lab math: OLS/ridge, logistic, metrics, paper backtest and small linear solver. */
import {
  classificationMetrics, correlation, fitLogistic, fitRegression, mean, predictLogistic, predictRegression,
  quantile, regressionMetrics, solveLinearSystem, std, tradingMetrics,
} from '../../../src/hypothesis/math';

describe('linear algebra and helpers', () => {
  it('solves a small linear system and refuses a singular one', () => {
    expect(solveLinearSystem([[2, 1], [1, 3]], [5, 10])).toEqual([1, 3]);
    expect(() => solveLinearSystem([[1, 2], [2, 4]], [1, 2])).toThrow(/singular/i);
    expect(mean([1, 2, 3])).toBe(2);
    expect(std([1, 2, 3], 1)).toBeCloseTo(1, 6);
    expect(std([5], 1)).toBe(0);
    expect(quantile([], 0.5)).toBe(0);
    expect(quantile([3, 1, 2, 4], 0.5)).toBe(2.5);
    expect(quantile([10], 0.8)).toBe(10);
  });

  it('computes Pearson correlation with safe fallbacks', () => {
    expect(correlation([1, 2, 3], [2, 4, 6])).toBeCloseTo(1, 6);
    expect(correlation([1, 2], [3, 3])).toBe(0);
    expect(correlation([1], [2])).toBe(0);
  });
});

describe('regression baselines', () => {
  const x = [[1], [2], [3], [4], [5], [6]];
  const y = [5, 7, 9, 11, 13, 15];

  it('fits OLS exactly, makes intervals and enforces design rules', () => {
    const model = fitRegression({ x, y });
    expect(model.kind).toBe('linear');
    const out = predictRegression(model, [[1], [6], [10]]);
    expect(out[0].prediction).toBeCloseTo(5, 5);
    expect(out[1].prediction).toBeCloseTo(15, 5);
    expect(out[2].prediction).toBeCloseTo(23, 5);
    expect(out[0].lower).toBeLessThanOrEqual(out[0].prediction);
    expect(out[0].upper).toBeGreaterThanOrEqual(out[0].prediction);
    expect(() => fitRegression({ x: [], y: [] })).toThrow(/at least/i);
    expect(() => fitRegression({ x: [[1], [2]], y: [1, 2] })).toThrow(/at least/i);
    expect(() => fitRegression({ x: [[1], [2, 3], [4]], y: [1, 2, 3] })).toThrow(/same finite/i);
    expect(() => fitRegression({ x: x.map(() => [1]), y })).toThrow(/singular/i);
  });

  it('shrinks coefficients with ridge and respects the interval setting', () => {
    const ols = fitRegression({ x, y });
    const ridge = fitRegression({ x, y, alpha: 10, interval: 0.9 });
    expect(ridge.kind).toBe('ridge');
    expect(Math.abs(ridge.coefficients[0])).toBeLessThan(Math.abs(ols.coefficients[0]));
    expect(ridge.intervalCoverage).toBe(0.9);
    expect(ridge.residualQuantile).toBeGreaterThan(0);
  });
});

describe('logistic baseline', () => {
  it('separates a simple binary event and predicts probabilities', () => {
    const x = [[-3], [-2], [-1], [1], [2], [3]];
    const y = [0, 0, 0, 1, 1, 1];
    const model = fitLogistic({ x, y, alpha: 0.01, iterations: 600 });
    const probs = predictLogistic(model, [[-3], [3]]);
    expect(probs[0]).toBeLessThan(0.5);
    expect(probs[1]).toBeGreaterThan(0.5);
    expect(() => fitLogistic({ x, y: [0, 1, 0, 1, 0, 2] })).toThrow(/0 and 1/i);
  });
});

describe('metrics', () => {
  it('reports regression error, direction and interval coverage', () => {
    const metrics = regressionMetrics({ actual: [1, 2, -1, 0], predicted: [1.1, 1.8, -0.8, 0.2], lower: [0.5, 1.2, -1.5, -0.4], upper: [1.5, 2.4, -0.1, 0.6] });
    expect(metrics.count).toBe(4);
    expect(metrics.mae).toBeCloseTo(0.175, 6);
    expect(metrics.rmse).toBeCloseTo(Math.sqrt((0.01 + 0.04 + 0.04 + 0.04) / 4), 6);
    expect(metrics.mape).toBeCloseTo((0.1 / 1 + 0.2 / 2 + 0.2 / 1) / 3, 6);
    expect(metrics.directionalAccuracy).toBe(0.75);
    expect(metrics.intervalCoverage).toBeCloseTo(1, 6);
    expect(metrics.meanIntervalWidth).toBeCloseTo((1 + 1.2 + 1.4 + 1) / 4, 6);
    expect(regressionMetrics({ actual: [], predicted: [] })).toEqual({ count: 0 });
    expect(regressionMetrics({ actual: [0], predicted: [1] }).mape).toBeUndefined();
  });

  it('reports classification accuracy, Brier score and calibration error', () => {
    const metrics = classificationMetrics({ actual: [0, 0, 1, 1], probability: [0.1, 0.4, 0.7, 0.9] });
    expect(metrics.count).toBe(4);
    expect(metrics.accuracy).toBe(1);
    expect(metrics.brierScore).toBeCloseTo((0.01 + 0.16 + 0.09 + 0.01) / 4, 6);
    expect(metrics.calibrationError).toBeGreaterThan(0);
    expect(metrics.positiveRate).toBe(0.5);
    expect(metrics.predictedPositiveRate).toBe(0.5);
    expect(classificationMetrics({ actual: [], probability: [] }).count).toBe(0);
    expect(classificationMetrics({ actual: [1, 0], probability: [0.4, 0.6], threshold: 0.3 }).accuracy).toBe(0.5);
  });
});

describe('paper trading metrics', () => {
  it('matches buy-and-hold when always long with zero costs', () => {
    const actual = [0.02, -0.01, 0.03, 0.01];
    const predicted = [0.5, 0.5, 0.5, 0.5];
    const out = tradingMetrics({ predictedReturns: predicted, actualReturns: actual, costBps: 0, slippageBps: 0 });
    expect(out.netReturn).toBeCloseTo(out.benchmarkReturn, 10);
    expect(out.trades).toBe(1);
    expect(out.turnover).toBe(0.25);
    expect(out.periods).toBe(4);
    expect(out.maxDrawdown).toBeLessThan(0);
    expect(Number.isFinite(out.sharpe)).toBe(true);
  });

  it('charges costs and slippage on every position change and goes flat on weak signals', () => {
    const actual = [0.02, 0.02, 0.02];
    const free = tradingMetrics({ predictedReturns: [1, 1, 1], actualReturns: actual, costBps: 0, slippageBps: 0 });
    const paid = tradingMetrics({ predictedReturns: [1, 1, 1], actualReturns: actual, costBps: 50, slippageBps: 50 });
    expect(paid.netReturn).toBeLessThan(free.netReturn);
    const flat = tradingMetrics({ predictedReturns: [-1, 0, -1], actualReturns: actual, costBps: 0, slippageBps: 0 });
    expect(flat.netReturn).toBe(0);
    expect(flat.benchmarkReturn).toBeCloseTo(free.benchmarkReturn, 10);
    const swing = tradingMetrics({ predictedReturns: [1, -1, 1], actualReturns: actual, costBps: 10, slippageBps: 0 });
    expect(swing.trades).toBe(3);
    expect(tradingMetrics({ predictedReturns: [1], actualReturns: [0], costBps: 0, slippageBps: 0 }).sharpe).toBe(0);
  });
});
