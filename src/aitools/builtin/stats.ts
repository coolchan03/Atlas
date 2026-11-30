/** Descriptive statistics, computed exactly (never estimated by the AI). "Sample" figures divide by n-1, as spreadsheets and statistics courses do by default. */

const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
const mean = (xs: number[]): number => sum(xs) / xs.length;

/** A percentile (0 to 100) with linear interpolation between ranks: the same as the spreadsheet function PERCENTILE.INC. */
export function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return NaN;
  const rank = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (rank - lo);
}

export interface Description { n: number; sum: number; mean: number; median: number; modes: number[]; min: number; max: number; range: number; variance: number; stdev: number; populationStdev: number; q1: number; q3: number; iqr: number }

/** Two lists that are to be paired point by point must be the same length and have at least two points. */
function samePoints(x: number[], y: number[]): void {
  if (x.length !== y.length) throw new Error(`x has ${x.length} numbers and y has ${y.length}: they must be the same length.`);
  if (x.length < 2) throw new Error('At least two points are needed.');
}

export function describe(values: number[]): Description {
  if (!values.length) throw new Error('Give at least one number.');
  const xs = values.slice().sort((a, b) => a - b);
  const n = xs.length;
  const m = mean(xs);
  const ss = sum(xs.map((x) => (x - m) ** 2));
  const counts = new Map<number, number>();
  for (const x of xs) counts.set(x, (counts.get(x) ?? 0) + 1);
  const top = [...counts.values()].reduce((a, b) => Math.max(a, b), 0);
  const [q1, q3] = [percentile(xs, 25), percentile(xs, 75)];
  return {
    n, sum: sum(xs), mean: m, median: percentile(xs, 50), modes: top > 1 ? [...counts].filter(([, c]) => c === top).map(([x]) => x) : [],
    min: xs[0], max: xs[n - 1], range: xs[n - 1] - xs[0], variance: n > 1 ? ss / (n - 1) : NaN, stdev: n > 1 ? Math.sqrt(ss / (n - 1)) : NaN,
    populationStdev: Math.sqrt(ss / n), q1, q3, iqr: q3 - q1,
  };
}

/** Pearson correlation of two lists of the same length. */
export function correlation(x: number[], y: number[]): number {
  samePoints(x, y);
  const [mx, my] = [mean(x), mean(y)];
  const num = sum(x.map((xi, i) => (xi - mx) * (y[i] - my)));
  const den = Math.sqrt(sum(x.map((xi) => (xi - mx) ** 2)) * sum(y.map((yi) => (yi - my) ** 2)));
  return den === 0 ? NaN : num / den;
}

/** The straight line y = slope * x + intercept that fits the points best (least squares), and how much of y it explains (r squared). */
export function regression(x: number[], y: number[]): { slope: number; intercept: number; r2: number } {
  samePoints(x, y);
  const [mx, my] = [mean(x), mean(y)];
  const sxx = sum(x.map((xi) => (xi - mx) ** 2));
  const slope = sxx === 0 ? NaN : sum(x.map((xi, i) => (xi - mx) * (y[i] - my))) / sxx;
  const intercept = my - slope * mx;
  const r = correlation(x, y);
  return { slope, intercept, r2: r * r };
}

/** Values far outside the middle half of the data (more than 1.5 times the interquartile range beyond the quartiles), with their positions. */
export function outliers(values: number[]): Array<{ index: number; value: number }> {
  const d = describe(values);
  const [low, high] = [d.q1 - 1.5 * d.iqr, d.q3 + 1.5 * d.iqr];
  return values.flatMap((value, index) => (value < low || value > high ? [{ index, value }] : []));
}
