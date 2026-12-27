/**
 * External Python checks for the Statistics results (audit F07 and F27). The expected values in
 * __tests__/fixtures/statistics/reference.json come from numpy, scipy and statsmodels through
 * scripts/statistics-reference.py; the app computes its own results here and the numbers must agree.
 */
import fs from 'fs';
import path from 'path';
import { fitOls } from '../../../src/statistics/fit';
import type { DataTable, RegressionOptions, RegressionResult } from '../../../src/statistics/types';

interface ExpectedCoefficient {
  name: string; estimate: number; stdError: number; ciLower: number; ciUpper: number; tStatistic: number; pValue: number;
}
interface ExpectedRow {
  sourceIndex: number; fitted: number; residual: number; leverage: number; standardizedResidual: number; cooksDistance: number;
}
interface ExpectedPrediction { sourceIndex: number; observed: number; predicted: number; residual: number }
interface ExpectedSplit { trainN?: number; testN?: number; folds?: number; rmse: number; mae: number; rSquared: number | null; predictions: ExpectedPrediction[] }
interface ExpectedFit {
  n: number; dfResidual: number; residualStandardError: number; rmse: number; mae: number; meanObserved: number;
  rSquared?: number; adjustedRSquared?: number; imputed?: Record<string, number>;
  coefficients: ExpectedCoefficient[]; rows: ExpectedRow[];
  holdout: ExpectedSplit | null; crossValidation: ExpectedSplit | null;
}
interface ReferenceCase { dataset: string; options: RegressionOptions; expected: ExpectedFit }
const FIXTURES = path.join(__dirname, '../../fixtures/statistics');
const reference = JSON.parse(fs.readFileSync(path.join(FIXTURES, 'reference.json'), 'utf8')) as {
  meta: { generatedBy: string; command: string; libraries: Record<string, string> };
  cases: Record<string, ReferenceCase>;
};
const tables = new Map<string, DataTable>();

function tableFor(name: string): DataTable {
  const cached = tables.get(name);
  if (cached) return cached;
  const lines = fs.readFileSync(path.join(FIXTURES, name), 'utf8').trim().split(/\r?\n/);
  const table = { columns: lines[0].split(','), rows: lines.slice(1).map((line) => line.split(',')) };
  tables.set(name, table);
  return table;
}

function expectClose(actual: unknown, expected: number, label: string): void {
  expect(typeof actual).toBe('number');
  const value = actual as number;
  const tolerance = 1e-8 * Math.max(1, Math.abs(expected));
  if (!Number.isFinite(value) || Math.abs(value - expected) > tolerance) {
    throw new Error(`${label}: expected ${expected}, got ${value} (tolerance ${tolerance})`);
  }
}

function compareCoefficients(actual: RegressionResult['coefficients'], expected: ExpectedCoefficient[]): void {
  expect(actual.map((term) => term.name)).toEqual(expected.map((term) => term.name));
  expected.forEach((wanted, index) => {
    const got = actual[index];
    expect(got.aliased).toBe(false);
    for (const field of ['estimate', 'stdError', 'ciLower', 'ciUpper', 'tStatistic', 'pValue'] as const) {
      expectClose(got[field], wanted[field], `${wanted.name}.${field}`);
    }
  });
}

function compareRows(actual: RegressionResult['rows'], expected: ExpectedRow[]): void {
  expect(actual.map((row) => row.sourceIndex)).toEqual(expected.map((row) => row.sourceIndex));
  expected.forEach((wanted, index) => {
    const got = actual[index];
    for (const field of ['fitted', 'residual', 'leverage', 'standardizedResidual', 'cooksDistance'] as const) {
      expectClose(got[field], wanted[field], `row ${wanted.sourceIndex}.${field}`);
    }
  });
}

function comparePredictions(actual: ExpectedPrediction[], expected: ExpectedPrediction[], label: string): void {
  const sortedActual = [...actual].sort((a, b) => a.sourceIndex - b.sourceIndex);
  const sortedExpected = [...expected].sort((a, b) => a.sourceIndex - b.sourceIndex);
  expect(sortedActual.map((row) => row.sourceIndex)).toEqual(sortedExpected.map((row) => row.sourceIndex));
  sortedActual.forEach((got, index) => {
    const wanted = sortedExpected[index];
    for (const field of ['observed', 'predicted', 'residual'] as const) {
      expectClose(got[field], wanted[field], `${label} row ${wanted.sourceIndex}.${field}`);
    }
  });
}

function compareSplit(actual: ExpectedSplit | null, expected: ExpectedSplit | null, label: string): void {
  if (!expected) {
    expect(actual).toBeNull();
    return;
  }
  expect(actual).not.toBeNull();
  const got = actual as ExpectedSplit;
  if (expected.trainN !== undefined) expect(got.trainN).toBe(expected.trainN);
  if (expected.testN !== undefined) expect(got.testN).toBe(expected.testN);
  if (expected.folds !== undefined) expect(got.folds).toBe(expected.folds);
  expectClose(got.rmse, expected.rmse, `${label}.rmse`);
  expectClose(got.mae, expected.mae, `${label}.mae`);
  if (expected.rSquared === null) expect(got.rSquared).toBeNull();
  else expectClose(got.rSquared, expected.rSquared, `${label}.rSquared`);
  comparePredictions(got.predictions, expected.predictions, label);
}

function compareFit(result: RegressionResult, expected: ExpectedFit, label: string): void {
  expect(result.n).toBe(expected.n);
  expect(result.dfResidual).toBe(expected.dfResidual);
  expectClose(result.residualStandardError, expected.residualStandardError, `${label}.residualStandardError`);
  expectClose(result.rmse, expected.rmse, `${label}.rmse`);
  expectClose(result.mae, expected.mae, `${label}.mae`);
  expectClose(result.meanObserved, expected.meanObserved, `${label}.meanObserved`);
  if (expected.rSquared !== undefined) expectClose(result.rSquared, expected.rSquared, `${label}.rSquared`);
  if (expected.adjustedRSquared !== undefined) expectClose(result.adjustedRSquared, expected.adjustedRSquared, `${label}.adjustedRSquared`);
  expect(result.imputed).toEqual(expected.imputed ?? {});
  compareCoefficients(result.coefficients, expected.coefficients);
  compareRows(result.rows, expected.rows);
  compareSplit(result.holdout as ExpectedSplit | null, expected.holdout, `${label}.holdout`);
  compareSplit(result.crossValidation as ExpectedSplit | null, expected.crossValidation, `${label}.crossValidation`);
}

describe('external Python reference values for Statistics (F07, F27)', () => {
  it('records the generator and library versions for the committed reference fixture', () => {
    expect(reference.meta.generatedBy).toBe('scripts/statistics-reference.py');
    expect(reference.meta.command).toContain('statistics-reference.py');
    for (const library of ['numpy', 'scipy', 'statsmodels']) expect(reference.meta.libraries[library]).toMatch(/^\d+\.\d+/);
    expect(Object.keys(reference.cases).sort()).toEqual(['classical_ols', 'complete_rows', 'hc3_robust', 'mean_imputation_holdout', 'no_intercept']);
  });

  for (const [name, item] of Object.entries(reference.cases)) {
    it(`matches the external reference for ${name}`, () => {
      const result = fitOls(tableFor(item.dataset), item.options);
      compareFit(result, item.expected, name);
    });
  }

  it('checks column means are fitted on training rows only for holdout and folds', () => {
    const item = reference.cases.mean_imputation_holdout;
    const result = fitOls(tableFor(item.dataset), item.options);
    // The held-out rows include missing predictor cells; their predictions use training-row means, not test means.
    expect(result.holdout?.predictions.length).toBe(item.expected.holdout?.predictions.length);
    expect(item.expected.imputed).toEqual({ x1: 3, x2: 2 });
    expect(result.droppedRows).toBe(1);
    expect(result.holdout?.trainN).toBe(14);
    expect(result.holdout?.testN).toBe(3);
  });
});
