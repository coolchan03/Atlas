/** Numerical helpers shared by the analysis tests: summaries, simple OLS, ranks, Levene and ANOVA sums. */
import { fUpperTail, studentTQuantile } from './distributions';
import type { GroupSummary } from './analysisTypes';

const EPS = 1e-12;

export const finiteValues = (values: number[]): number[] => values.filter((value) => Number.isFinite(value));
export const meanOf = (values: number[]): number => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0);

export function varianceOf(values: number[]): number {
  if (values.length < 2) return 0;
  const avg = meanOf(values);
  return values.reduce((sum, value) => sum + (value - avg) ** 2, 0) / (values.length - 1);
}

/** Linear-interpolated quantile for sorted or unsorted values and q in [0, 1]. */
export function quantileOf(values: number[], q: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const position = Math.min(1, Math.max(0, q)) * (sorted.length - 1);
  const low = Math.floor(position);
  const high = Math.ceil(position);
  if (low === high) return sorted[low];
  return sorted[low] + (sorted[high] - sorted[low]) * (position - low);
}

export function summarize(input: { name: string; values: number[]; confidence: number }): GroupSummary {
  const values = finiteValues(input.values);
  const n = values.length;
  const mean = meanOf(values);
  const sd = Math.sqrt(varianceOf(values));
  const se = n > 1 ? sd / Math.sqrt(n) : 0;
  const critical = n > 1 ? studentTQuantile(1 - (1 - input.confidence) / 2, n - 1) : 0;
  const half = Number.isFinite(critical) ? critical * se : 0;
  return {
    name: input.name, n, mean, sd, se,
    min: quantileOf(values, 0), q1: quantileOf(values, 0.25), median: quantileOf(values, 0.5),
    q3: quantileOf(values, 0.75), max: quantileOf(values, 1),
    ciLower: mean - half, ciUpper: mean + half,
  };
}

export interface SimpleFit {
  slope: number;
  intercept: number;
  residualSd: number;
  sxx: number;
  xMean: number;
  n: number;
  fitted: number[];
  residuals: number[];
}

/** OLS line y = intercept + slope * x. Returns null when x has no variation or n < 3. */
export function simpleFit(input: { x: number[]; y: number[] }): SimpleFit | null {
  const { x, y } = input;
  const n = Math.min(x.length, y.length);
  if (n < 3) return null;
  const xMean = meanOf(x.slice(0, n));
  const yMean = meanOf(y.slice(0, n));
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = x[i] - xMean;
    sxx += dx * dx;
    sxy += dx * (y[i] - yMean);
  }
  if (sxx <= EPS) return null;
  const slope = sxy / sxx;
  const intercept = yMean - slope * xMean;
  const fitted = x.slice(0, n).map((value) => intercept + slope * value);
  const residuals = y.slice(0, n).map((value, index) => value - fitted[index]);
  const sse = residuals.reduce((sum, value) => sum + value * value, 0);
  const residualSd = n > 2 ? Math.sqrt(sse / (n - 2)) : 0;
  return { slope, intercept, residualSd, sxx, xMean, n, fitted, residuals };
}

/** Ranks with average values for ties (1-based), used by Spearman correlation. */
export function ranksOf(values: number[]): number[] {
  const order = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value);
  const ranks = new Array<number>(values.length).fill(0);
  let i = 0;
  while (i < order.length) {
    let j = i;
    while (j + 1 < order.length && order[j + 1].value === order[i].value) j += 1;
    const average = (i + j) / 2 + 1;
    for (let k = i; k <= j; k += 1) ranks[order[k].index] = average;
    i = j + 1;
  }
  return ranks;
}

export function pearson(input: { x: number[]; y: number[] }): number {
  const n = Math.min(input.x.length, input.y.length);
  if (n < 2) return NaN;
  const xMean = meanOf(input.x.slice(0, n));
  const yMean = meanOf(input.y.slice(0, n));
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = input.x[i] - xMean;
    const dy = input.y[i] - yMean;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  if (sxx <= EPS || syy <= EPS) return NaN;
  return Math.max(-1, Math.min(1, sxy / Math.sqrt(sxx * syy)));
}

export interface OneWaySums {
  k: number;
  n: number;
  grandMean: number;
  ssBetween: number;
  ssWithin: number;
  df1: number;
  df2: number;
  f: number;
  pValue: number;
}

/** Classic one-way ANOVA sums and F test for groups with at least one value each. */
export function oneWaySums(groups: number[][]): OneWaySums {
  const cleaned = groups.map(finiteValues).filter((values) => values.length > 0);
  const k = cleaned.length;
  const n = cleaned.reduce((sum, values) => sum + values.length, 0);
  const grandMean = meanOf(cleaned.flat());
  let ssBetween = 0;
  let ssWithin = 0;
  for (const values of cleaned) {
    const groupMean = meanOf(values);
    ssBetween += values.length * (groupMean - grandMean) ** 2;
    for (const value of values) ssWithin += (value - groupMean) ** 2;
  }
  const df1 = k - 1;
  const df2 = n - k;
  const msBetween = df1 > 0 ? ssBetween / df1 : 0;
  const msWithin = df2 > 0 ? ssWithin / df2 : 0;
  let f = 0;
  let pValue = 1;
  if (msWithin > EPS) {
    f = msBetween / msWithin;
    pValue = fUpperTail(f, df1, df2);
  } else if (ssBetween > EPS) {
    f = Infinity;
    pValue = 0;
  }
  return { k, n, grandMean, ssBetween, ssWithin, df1, df2, f, pValue };
}

export interface LeveneResult {
  f: number;
  df1: number;
  df2: number;
  pValue: number;
  unequal: boolean;
}

/** Levene test with median centering (Brown-Forsythe style). It checks equal group variances. */
export function leveneTest(groups: number[][], alpha: number): LeveneResult {
  const cleaned = groups.map(finiteValues).filter((values) => values.length > 0);
  const spread = cleaned.map((values) => {
    const center = quantileOf(values, 0.5);
    return values.map((value) => Math.abs(value - center));
  });
  const sums = oneWaySums(spread);
  return { f: sums.f, df1: sums.df1, df2: sums.df2, pValue: sums.pValue, unequal: sums.pValue < alpha };
}
