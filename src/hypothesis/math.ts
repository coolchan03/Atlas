/**
 * Small, dependency-free statistics for Hypothesis Lab: OLS and ridge regression, L2 logistic regression,
 * residual prediction intervals, regression and classification metrics, and a long-only paper backtest.
 * All functions are deterministic and pure, so the same data and manifest always reproduce the same numbers.
 */
import type { ClassificationMetrics, RegressionMetrics, TradingMetrics } from './types';

export interface RegressionModel {
  kind: 'linear' | 'ridge';
  means: number[];
  stds: number[];
  coefficients: number[];
  intercept: number;
  residualQuantile: number;
  intervalCoverage: number;
}

export interface LogisticModel {
  means: number[];
  stds: number[];
  coefficients: number[];
  intercept: number;
}

export interface RegressionPrediction { prediction: number; lower: number; upper: number }

const TRADING_PERIODS_PER_YEAR = 252;

export function mean(values: number[]): number {
  return values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : 0;
}

export function std(values: number[], ddof = 0): number {
  if (values.length - ddof <= 0) return 0;
  const avg = mean(values);
  const variance = values.reduce((sum, v) => sum + (v - avg) ** 2, 0) / (values.length - ddof);
  return Math.sqrt(Math.max(0, variance));
}

/** Linear-interpolated quantile for values in 0..1. Pure. */
export function quantile(values: number[], q: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const position = Math.min(1, Math.max(0, q)) * (sorted.length - 1);
  const low = Math.floor(position);
  const high = Math.ceil(position);
  if (low === high) return sorted[low];
  return sorted[low] + (sorted[high] - sorted[low]) * (position - low);
}

const sigmoid = (z: number): number => 1 / (1 + Math.exp(-Math.max(-35, Math.min(35, z))));

interface Standardized { rows: number[][]; means: number[]; stds: number[] }

function standardize(x: number[][], featureCount: number): Standardized {
  const means = Array.from({ length: featureCount }, (_, j) => mean(x.map((row) => row[j])));
  const stds = Array.from({ length: featureCount }, (_, j) => {
    const s = std(x.map((row) => row[j]));
    return s > 1e-12 ? s : 1;
  });
  return { rows: x.map((row) => row.map((v, j) => (v - means[j]) / stds[j])), means, stds };
}

function validateDesign(x: number[][], y: number[], featureCount: number): void {
  if (!featureCount) throw new Error('Add at least one numeric feature column.');
  if (y.length !== x.length) throw new Error('Feature and target rows do not line up.');
  if (y.length < Math.max(3, featureCount + 1)) throw new Error(`Need at least ${Math.max(3, featureCount + 1)} usable rows for ${featureCount} features.`);
  if (x.some((row) => row.length !== featureCount || row.some((v) => !Number.isFinite(v)))) throw new Error('Every feature row must have the same finite numbers.');
  if (y.some((v) => !Number.isFinite(v))) throw new Error('Every target value must be a finite number.');
}

/** Solves A * beta = b by Gaussian elimination with partial pivoting. A is n x n. Pure. */
export function solveLinearSystem(a: number[][], b: number[]): number[] {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r][col]) > Math.abs(m[pivot][col])) pivot = r;
    if (Math.abs(m[pivot][col]) < 1e-12) throw new Error('The feature matrix is singular. Remove duplicate or constant columns.');
    [m[col], m[pivot]] = [m[pivot], m[col]];
    const divisor = m[col][col];
    for (let c = col; c <= n; c++) m[col][c] /= divisor;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = m[r][col];
      if (factor === 0) continue;
      for (let c = col; c <= n; c++) m[r][c] -= factor * m[col][c];
    }
  }
  return m.map((row) => row[n]);
}

interface FitInput { x: number[][]; y: number[]; alpha?: number; interval?: number }

/** OLS (alpha 0) or ridge regression with an unpenalized intercept, standardized features and residual interval. */
export function fitRegression(input: FitInput): RegressionModel {
  const { x, y } = input;
  const alpha = Math.max(0, input.alpha ?? 0);
  const coverage = Math.min(0.99, Math.max(0.5, input.interval ?? 0.8));
  const featureCount = x[0]?.length ?? 0;
  validateDesign(x, y, featureCount);
  const z = standardize(x, featureCount);
  const k = featureCount + 1;
  const gram = Array.from({ length: k }, () => Array(k).fill(0));
  const rhs = Array(k).fill(0);
  for (let i = 0; i < z.rows.length; i++) {
    const aug = [1, ...z.rows[i]];
    for (let r = 0; r < k; r++) {
      rhs[r] += aug[r] * y[i];
      for (let c = 0; c < k; c++) gram[r][c] += aug[r] * aug[c];
    }
  }
  for (let j = 1; j < k; j++) gram[j][j] += alpha;
  const beta = solveLinearSystem(gram, rhs);
  const residuals = z.rows.map((row, i) => {
    const fitted = beta[0] + row.reduce((sum, v, j) => sum + v * beta[j + 1], 0);
    return Math.abs(y[i] - fitted);
  });
  return {
    kind: alpha > 0 ? 'ridge' : 'linear', means: z.means, stds: z.stds,
    coefficients: beta.slice(1), intercept: beta[0], residualQuantile: quantile(residuals, coverage), intervalCoverage: coverage,
  };
}

export function predictRegression(model: RegressionModel, xRows: number[][]): RegressionPrediction[] {
  return xRows.map((row) => {
    const z = row.map((v, j) => (v - model.means[j]) / model.stds[j]);
    const prediction = model.intercept + z.reduce((sum, v, j) => sum + v * model.coefficients[j], 0);
    return { prediction, lower: prediction - model.residualQuantile, upper: prediction + model.residualQuantile };
  });
}

interface LogisticInput { x: number[][]; y: number[]; alpha?: number; iterations?: number; learningRate?: number }

/** Logistic regression for a 0 or 1 event, using batch gradient descent on standardized features. Pure. */
export function fitLogistic(input: LogisticInput): LogisticModel {
  const { x, y } = input;
  const alpha = Math.max(0, input.alpha ?? 1);
  const iterations = Math.max(50, Math.min(2000, input.iterations ?? 500));
  const learningRate = input.learningRate ?? 0.3;
  const featureCount = x[0]?.length ?? 0;
  validateDesign(x, y, featureCount);
  if (y.some((v) => v !== 0 && v !== 1)) throw new Error('Logistic regression needs an event target with only 0 and 1 values.');
  const z = standardize(x, featureCount);
  const coefficients = Array(featureCount).fill(0);
  let intercept = 0;
  const n = z.rows.length;
  for (let step = 0; step < iterations; step++) {
    const grad = Array(featureCount).fill(0);
    let grad0 = 0;
    for (let i = 0; i < n; i++) {
      const prob = sigmoid(intercept + z.rows[i].reduce((sum, v, j) => sum + v * coefficients[j], 0));
      const err = prob - y[i];
      grad0 += err;
      for (let j = 0; j < featureCount; j++) grad[j] += err * z.rows[i][j];
    }
    intercept -= learningRate * (grad0 / n);
    for (let j = 0; j < featureCount; j++) coefficients[j] -= learningRate * (grad[j] / n + (alpha / n) * coefficients[j]);
  }
  return { means: z.means, stds: z.stds, coefficients, intercept };
}

export function predictLogistic(model: LogisticModel, xRows: number[][]): number[] {
  return xRows.map((row) => {
    const z = row.map((v, j) => (v - model.means[j]) / model.stds[j]);
    return sigmoid(model.intercept + z.reduce((sum, v, j) => sum + v * model.coefficients[j], 0));
  });
}

interface RegressionMetricInput { actual: number[]; predicted: number[]; lower?: number[]; upper?: number[] }

export function regressionMetrics(input: RegressionMetricInput): RegressionMetrics {
  const { actual, predicted, lower, upper } = input;
  const count = Math.min(actual.length, predicted.length);
  if (!count) return { count: 0 };
  let absSum = 0;
  let sqSum = 0;
  let pctSum = 0;
  let pctCount = 0;
  let directionHits = 0;
  let covered = 0;
  let widthSum = 0;
  for (let i = 0; i < count; i++) {
    const error = actual[i] - predicted[i];
    absSum += Math.abs(error);
    sqSum += error * error;
    if (actual[i] !== 0) { pctSum += Math.abs(error / actual[i]); pctCount++; }
    const signA = Math.sign(actual[i]);
    const signP = Math.sign(predicted[i]);
    if (signA === signP) directionHits++;
    if (lower && upper) {
      widthSum += upper[i] - lower[i];
      if (actual[i] >= lower[i] && actual[i] <= upper[i]) covered++;
    }
  }
  const out: RegressionMetrics = {
    count,
    mae: absSum / count,
    rmse: Math.sqrt(sqSum / count),
    directionalAccuracy: directionHits / count,
  };
  if (pctCount) out.mape = pctSum / pctCount;
  if (lower && upper) {
    out.intervalCoverage = covered / count;
    out.meanIntervalWidth = widthSum / count;
  }
  return out;
}

interface ClassificationMetricInput { actual: number[]; probability: number[]; threshold?: number }

/** Accuracy, Brier score, expected calibration error over 5 bins, and predicted/actual positive rates. */
export function classificationMetrics(input: ClassificationMetricInput): ClassificationMetrics {
  const { actual, probability } = input;
  const threshold = input.threshold ?? 0.5;
  const count = Math.min(actual.length, probability.length);
  if (!count) return { count: 0, accuracy: 0, brierScore: 0, calibrationError: 0, positiveRate: 0, predictedPositiveRate: 0 };
  let correct = 0;
  let brier = 0;
  let positives = 0;
  let predictedPositives = 0;
  const bins = Array.from({ length: 5 }, () => ({ predicted: 0, observed: 0, n: 0 }));
  for (let i = 0; i < count; i++) {
    const p = Math.min(1, Math.max(0, probability[i]));
    const y = actual[i] ? 1 : 0;
    if ((p >= threshold ? 1 : 0) === y) correct++;
    brier += (p - y) ** 2;
    positives += y;
    if (p >= threshold) predictedPositives++;
    const bin = bins[Math.min(4, Math.floor(p * 5))];
    bin.predicted += p; bin.observed += y; bin.n++;
  }
  const calibrationError = bins.reduce((sum, bin) => (bin.n ? sum + (bin.n / count) * Math.abs(bin.predicted / bin.n - bin.observed / bin.n) : sum), 0);
  return {
    count, accuracy: correct / count, brierScore: brier / count, calibrationError,
    positiveRate: positives / count, predictedPositiveRate: predictedPositives / count,
  };
}

interface TradingInput {
  predictedReturns: number[];
  actualReturns: number[];
  costBps: number;
  slippageBps: number;
}

function maxDrawdownOf(returns: number[]): number {
  let equity = 1;
  let peak = 1;
  let worst = 0;
  for (const r of returns) {
    equity *= 1 + r;
    peak = Math.max(peak, equity);
    worst = Math.min(worst, equity / peak - 1);
  }
  return worst;
}

/** Long-only paper backtest: long when predicted return > 0, flat otherwise. Costs apply on position changes. */
export function tradingMetrics(input: TradingInput): TradingMetrics {
  const { predictedReturns, actualReturns } = input;
  const count = Math.min(predictedReturns.length, actualReturns.length);
  const costRate = Math.max(0, input.costBps + input.slippageBps) / 10_000;
  const net: number[] = [];
  let previous = 0;
  let turnover = 0;
  let trades = 0;
  for (let i = 0; i < count; i++) {
    const position = predictedReturns[i] > 0 ? 1 : 0;
    const change = Math.abs(position - previous);
    const cost = change * costRate;
    net.push(position * actualReturns[i] - cost);
    turnover += change;
    if (change > 0) trades++;
    previous = position;
  }
  const netReturn = net.reduce((equity, r) => equity * (1 + r), 1) - 1;
  const benchmarkReturn = actualReturns.slice(0, count).reduce((equity, r) => equity * (1 + r), 1) - 1;
  const deviation = std(net, 1);
  const sharpe = deviation > 1e-12 ? (mean(net) / deviation) * Math.sqrt(TRADING_PERIODS_PER_YEAR) : 0;
  return {
    netReturn, benchmarkReturn, maxDrawdown: maxDrawdownOf(net), sharpe,
    turnover: count ? turnover / count : 0, trades, periods: count,
    costBps: Math.max(0, input.costBps), slippageBps: Math.max(0, input.slippageBps),
  };
}

/** Pearson correlation, used for sanity checks and sensitivity notes. */
export function correlation(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (n < 2) return 0;
  const ax = mean(a.slice(0, n));
  const bx = mean(b.slice(0, n));
  let num = 0; let da = 0; let db = 0;
  for (let i = 0; i < n; i++) {
    num += (a[i] - ax) * (b[i] - bx);
    da += (a[i] - ax) ** 2;
    db += (b[i] - bx) ** 2;
  }
  return da > 0 && db > 0 ? num / Math.sqrt(da * db) : 0;
}
