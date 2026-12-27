/** Fitting an ordinary least squares model with Householder QR, inference and influence diagnostics. */
import {
  applyQt, inverseCrossProduct, invertUpper, multiply, qrDecompose, solveUpper,
  studentTPValue, studentTQuantile,
} from './matrix';
import type { CoefficientResult } from './types';

export interface CoreOptions {
  /** Predictor names in xRows column order. */
  names: string[];
  includeIntercept: boolean;
  confidence: number;
  robust: boolean;
}

export interface CoreFit {
  n: number;
  rank: number;
  df: number;
  beta: number[];
  coefficients: CoefficientResult[];
  fitted: number[];
  residuals: number[];
  leverage: number[];
  standardizedResiduals: Array<number | null>;
  cooks: number[];
  rSquared: number;
  adjustedRSquared: number;
  residualStandardError: number;
  rmse: number;
  mae: number;
  meanObserved: number;
  warnings: string[];
  aliasedNames: string[];
}

const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0);
const meanOf = (values: number[]): number => (values.length ? sum(values) / values.length : 0);
const EPS = 1e-12;

function designNames(options: CoreOptions): string[] {
  return options.includeIntercept ? ['(Intercept)', ...options.names] : [...options.names];
}

function buildDesign(xRows: number[][], includeIntercept: boolean): number[][] {
  return xRows.map((row) => (includeIntercept ? [1, ...row] : [...row]));
}

function scaleColumns(design: number[][], includeIntercept: boolean): { scaled: number[][]; scales: number[] } {
  const n = design.length;
  const p = design[0].length;
  const scales = new Array<number>(p).fill(1);
  for (let j = 0; j < p; j += 1) {
    if (includeIntercept && j === 0) continue;
    const rms = Math.sqrt(sum(design.map((row) => row[j] * row[j])) / n);
    scales[j] = rms > EPS ? rms : 1;
  }
  const scaled = design.map((row) => row.map((value, j) => value / scales[j]));
  return { scaled, scales };
}

function leverageAt(row: number[], bread: number[][]): number {
  let value = 0;
  for (let a = 0; a < row.length; a += 1) {
    let inner = 0;
    for (let b = 0; b < row.length; b += 1) inner += bread[a][b] * row[b];
    value += row[a] * inner;
  }
  return Math.max(0, Math.min(1, value));
}

interface CovarianceInput {
  bread: number[][];
  scaled: number[][];
  active: number[];
  residuals: number[];
  leverage: number[];
  sigma2: number;
  robust: boolean;
}

function activeCovariance(input: CovarianceInput): number[][] {
  const { bread, scaled, active, residuals, leverage, sigma2, robust } = input;
  const rank = active.length;
  if (!robust) return bread.map((row) => row.map((value) => value * sigma2));
  const meat = Array.from({ length: rank }, () => new Array<number>(rank).fill(0));
  for (let i = 0; i < residuals.length; i += 1) {
    let weight = residuals[i] * residuals[i];
    if (weight !== 0) {
      const gap = Math.max(1 - leverage[i], 1e-8);
      weight /= gap * gap;
    }
    if (weight === 0) continue;
    for (let a = 0; a < rank; a += 1) {
      const va = scaled[i][active[a]] * weight;
      for (let b = 0; b < rank; b += 1) meat[a][b] += va * scaled[i][active[b]];
    }
  }
  return multiply(multiply(bread, meat), bread);
}

function correlationWarnings(xRows: number[][], names: string[]): string[] {
  const warnings: string[] = [];
  for (let a = 0; a < names.length; a += 1) {
    const xa = xRows.map((row) => row[a]);
    const ma = meanOf(xa);
    const va = sum(xa.map((v) => (v - ma) * (v - ma)));
    if (va <= EPS) continue;
    for (let b = a + 1; b < names.length; b += 1) {
      const xb = xRows.map((row) => row[b]);
      const mb = meanOf(xb);
      const vb = sum(xb.map((v) => (v - mb) * (v - mb)));
      if (vb <= EPS) continue;
      let cov = 0;
      for (let i = 0; i < xa.length; i += 1) cov += (xa[i] - ma) * (xb[i] - mb);
      const r = cov / Math.sqrt(va * vb);
      if (Math.abs(r) >= 0.9) {
        warnings.push(`"${names[a]}" and "${names[b]}" are strongly correlated (r = ${r.toFixed(2)}). Their separate effects are hard to estimate.`);
      }
    }
  }
  return warnings;
}

interface CoefficientInput {
  names: string[];
  beta: number[];
  covariances: Array<Array<number | null>>;
  aliased: Set<number>;
  df: number;
  confidence: number;
  perfectFit: boolean;
}

function buildCoefficients(input: CoefficientInput): CoefficientResult[] {
  const { names, beta, covariances, aliased, df, confidence, perfectFit } = input;
  const critical = studentTQuantile(1 - (1 - confidence) / 2, df);
  return names.map((name, index) => {
    const estimate = beta[index];
    if (aliased.has(index)) {
      return { name, estimate: 0, stdError: null, ciLower: null, ciUpper: null, tStatistic: null, pValue: null, aliased: true };
    }
    const variance = covariances[index][index];
    const stdError = variance === null ? null : perfectFit ? 0 : Math.sqrt(Math.max(0, variance));
    if (stdError === null) {
      return { name, estimate, stdError: null, ciLower: null, ciUpper: null, tStatistic: null, pValue: null, aliased: false };
    }
    const halfWidth = critical * stdError;
    const usable = stdError > 0 && Number.isFinite(stdError);
    const tStatistic = usable ? estimate / stdError : null;
    return {
      name, estimate, stdError,
      ciLower: estimate - halfWidth,
      ciUpper: estimate + halfWidth,
      tStatistic,
      pValue: tStatistic === null ? null : studentTPValue(tStatistic, df),
      aliased: false,
    };
  });
}

/**
 * Fit y on xRows. Row count must exceed the number of design columns; rank deficiency from
 * constant or collinear predictors is reported, with aliased terms set to 0 and left out.
 */
export function fitCore(y: number[], xRows: number[][], options: CoreOptions): CoreFit {
  const n = y.length;
  if (!n || xRows.length !== n) throw new Error('The target and predictor columns must have the same number of rows.');
  if (options.names.length === 0) throw new Error('Choose at least one predictor column.');
  const names = designNames(options);
  const p = names.length;
  const design = buildDesign(xRows, options.includeIntercept);
  if (n <= p) {
    const interceptNote = options.includeIntercept ? 'intercept plus ' : '';
    throw new Error(`Need more rows than model terms: ${n} rows for ${p} terms (${interceptNote}${options.names.length} predictor${options.names.length === 1 ? '' : 's'}). Add rows or remove predictors.`);
  }
  const { scaled, scales } = scaleColumns(design, options.includeIntercept);
  const qr = qrDecompose(scaled);
  const rank = qr.rank;
  if (rank === 0) throw new Error('No usable terms remain. Check the selected columns for empty or constant values.');
  const qtb = applyQt(qr, y);
  const z = solveUpper(qr.r, qtb, rank);
  const active = qr.perm.slice(0, rank);
  const aliasedIndices = qr.perm.slice(rank);
  const beta = new Array<number>(p).fill(0);
  active.forEach((designIndex, index) => { beta[designIndex] = z[index] / scales[designIndex]; });

  const fitted = design.map((row) => sum(row.map((value, j) => value * beta[j])));
  const residuals = y.map((value, i) => value - fitted[i]);
  const sse = sum(residuals.map((value) => value * value));
  const meanObserved = meanOf(y);
  const sst = sum(y.map((value) => (value - meanObserved) * (value - meanObserved)));
  const df = n - rank;
  const sigma2 = df > 0 ? sse / df : 0;
  const rSquared = sst > EPS ? 1 - sse / sst : (sse <= EPS ? 1 : 0);
  const adjustedRSquared = df > 0 ? 1 - (1 - rSquared) * ((n - 1) / df) : rSquared;
  const residualStandardError = Math.sqrt(Math.max(0, sigma2));
  const rmse = Math.sqrt(sse / n);
  const mae = sum(residuals.map((value) => Math.abs(value))) / n;

  const rInv = invertUpper(qr.r, rank);
  const breadScaled = inverseCrossProduct(rInv);
  const leverage = scaled.map((row) => leverageAt(active.map((j) => row[j]), breadScaled));
  const covScaled = activeCovariance({ bread: breadScaled, scaled, active, residuals, leverage, sigma2, robust: options.robust });
  const covariances: Array<Array<number | null>> = Array.from({ length: p }, () => new Array<number | null>(p).fill(null));
  for (let a = 0; a < rank; a += 1) {
    for (let b = 0; b < rank; b += 1) {
      const i = active[a];
      const j = active[b];
      covariances[i][j] = covScaled[a][b] / (scales[i] * scales[j]);
    }
  }

  const aliasedSet = new Set(aliasedIndices);
  const coefficients = buildCoefficients({ names, beta, covariances, aliased: aliasedSet, df, confidence: options.confidence, perfectFit: residualStandardError <= EPS });
  const standardizedResiduals = residuals.map((value, i) => {
    const gap = 1 - leverage[i];
    return residualStandardError > EPS && gap > EPS ? value / (residualStandardError * Math.sqrt(gap)) : null;
  });
  const cooks = residuals.map((value, i) => {
    const gap = 1 - leverage[i];
    if (sigma2 <= EPS || gap <= EPS) return 0;
    return ((value * value) / (rank * sigma2)) * (leverage[i] / (gap * gap));
  });

  const warnings: string[] = [];
  const aliasedNames = aliasedIndices.map((index) => names[index]);
  for (const name of aliasedNames) {
    warnings.push(`"${name}" was left out because it is constant or collinear with other terms (rank deficient model).`);
  }
  warnings.push(...correlationWarnings(xRows, options.names));
  const diagonals = Array.from({ length: rank }, (_, i) => Math.abs(qr.r[i][i])).filter((value) => value > EPS);
  if (diagonals.length > 1) {
    const ratio = Math.max(...diagonals) / Math.min(...diagonals);
    if (ratio > 30) warnings.push(`The predictors are close to collinear (scaled condition ratio ${ratio.toFixed(1)}). Coefficient estimates may be unstable.`);
  }
  return {
    n, rank, df, beta, coefficients, fitted, residuals, leverage, standardizedResiduals, cooks,
    rSquared, adjustedRSquared, residualStandardError, rmse, mae, meanObserved, warnings, aliasedNames,
  };
}

/** Predict one row from fitted design coefficients (aliased terms are zero). */
export function predictWithBeta(beta: number[], includeIntercept: boolean, predictorValues: number[]): number {
  let value = includeIntercept ? beta[0] : 0;
  const offset = includeIntercept ? 1 : 0;
  for (let i = 0; i < predictorValues.length; i += 1) value += (beta[offset + i] ?? 0) * predictorValues[i];
  return value;
}
