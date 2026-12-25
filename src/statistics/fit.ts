/** Preparing pasted data, fitting the OLS model, holdout and cross-validation checks. */
import { fitCore, predictWithBeta, type CoreFit, type CoreOptions } from './core';
import { interpretRegression } from './interpret';
import { parseNumberCell } from './parse';
import type {
  CrossValidationResult, DataTable, HoldoutMode, HoldoutResult, MissingPolicy, PredictionRow, RegressionOptions,
  RegressionOutcome, RegressionResult, RowDiagnostic,
} from './types';

interface RawRow {
  sourceIndex: number;
  y: number;
  xs: Array<number | null>;
}

interface Prepared {
  y: number[];
  xRows: number[][];
  sourceIndices: number[];
  nOriginal: number;
  droppedRows: number;
  imputed: Record<string, number>;
}

interface RawRows {
  rows: RawRow[];
  nOriginal: number;
}

interface NormalizedOptions {
  target: string;
  predictors: string[];
  includeIntercept: boolean;
  missingPolicy: MissingPolicy;
  confidence: number;
  robust: boolean;
  folds: number;
  holdoutPercent: number;
  holdoutMode: HoldoutMode;
  seed: number;
}

function checkedColumns(table: DataTable, options: RegressionOptions): { target: string; predictors: string[] } {
  const target = String(options.target ?? '').trim();
  if (!target) throw new Error('Choose a target column to explain.');
  if (!table.columns.includes(target)) throw new Error(`The target column "${target}" is not in the table.`);
  const predictors = Array.from(new Set((options.predictors ?? []).map((name) => String(name).trim()).filter(Boolean)));
  if (!predictors.length) throw new Error('Choose at least one predictor column.');
  for (const name of predictors) {
    if (!table.columns.includes(name)) throw new Error(`The predictor column "${name}" is not in the table.`);
    if (name === target) throw new Error('The target column cannot also be a predictor.');
  }
  return { target, predictors };
}

function checkedNumbers(options: RegressionOptions): {
  missingPolicy: MissingPolicy; confidence: number; folds: number; holdoutPercent: number; holdoutMode: HoldoutMode; seed: number;
} {
  const missingPolicy = options.missingPolicy ?? 'complete';
  if (missingPolicy !== 'complete' && missingPolicy !== 'mean') throw new Error('Unknown missing-data policy.');
  const confidence = options.confidence ?? 0.95;
  if (!(confidence > 0.5 && confidence < 1)) throw new Error('Confidence must be between 50% and 100%, for example 95%.');
  const folds = options.folds ?? 5;
  if (!Number.isInteger(folds) || (folds !== 0 && (folds < 2 || folds > 10))) throw new Error('Cross-validation folds must be 0 (off) or a whole number from 2 to 10.');
  const holdoutPercent = options.holdoutPercent ?? 0;
  if (!(holdoutPercent >= 0 && holdoutPercent <= 80)) throw new Error('Holdout share must be between 0% and 80%.');
  const holdoutMode = options.holdoutMode ?? 'tail';
  if (holdoutMode !== 'tail' && holdoutMode !== 'random') throw new Error('Unknown holdout row order.');
  const seed = options.seed ?? 42;
  if (!Number.isInteger(seed)) throw new Error('The shuffle seed must be a whole number.');
  return { missingPolicy, confidence, folds, holdoutPercent, holdoutMode, seed };
}

function normalizeOptions(table: DataTable, options: RegressionOptions): NormalizedOptions {
  const { target, predictors } = checkedColumns(table, options);
  const numbers = checkedNumbers(options);
  return { target, predictors, includeIntercept: options.includeIntercept !== false, robust: options.robust === true, ...numbers };
}

function readCell(raw: string | undefined, column: string, rowNumber: number): number | null {
  const value = parseNumberCell(raw);
  if (value !== null && Number.isNaN(value)) {
    throw new Error(`Row ${rowNumber}, column "${column}": "${String(raw)}" is not a number.`);
  }
  return value;
}

/**
 * Reads rows and keeps only the rows eligible for analysis. Rows with a missing target value are excluded
 * before any split. With the complete-row policy, rows with a missing predictor are excluded here too.
 * With mean filling, missing predictor cells stay null here so each training split computes its own means.
 */
function readRawRows(table: DataTable, options: NormalizedOptions): RawRows {
  const targetIndex = table.columns.indexOf(options.target);
  const predictorIndexes = options.predictors.map((name) => table.columns.indexOf(name));
  const parsed = table.rows.map((row, index) => ({
    sourceIndex: index + 1,
    y: readCell(row[targetIndex], options.target, index + 1),
    xs: predictorIndexes.map((columnIndex) => readCell(row[columnIndex], table.columns[columnIndex], index + 1)),
  }));
  const withTarget = parsed.filter((row): row is RawRow => row.y !== null);
  const rows = options.missingPolicy === 'complete'
    ? withTarget.filter((row) => row.xs.every((value) => value !== null))
    : withTarget;
  return { rows, nOriginal: table.rows.length };
}

/**
 * Computes predictor means from the training rows only and fills missing predictor cells in both the training
 * rows and any held-out rows. Test rows never influence these means.
 */
function imputeFromTraining(rows: RawRow[], options: NormalizedOptions): { y: number[]; xRows: number[][]; means: number[] } {
  const means = options.predictors.map((name, index) => {
    const values = rows.map((row) => row.xs[index]).filter((value): value is number => value !== null);
    if (!values.length) throw new Error(`Predictor "${name}" has no numeric values to fill missing cells with.`);
    return values.reduce((total, value) => total + value, 0) / values.length;
  });
  const fill = (row: RawRow): number[] => row.xs.map((value, index) => (value === null ? means[index] : value));
  return { y: rows.map((row) => row.y), xRows: rows.map(fill), means };
}

function countImputed(rows: RawRow[], predictors: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const row of rows) {
    row.xs.forEach((value, index) => {
      if (value === null) counts[predictors[index]] = (counts[predictors[index]] ?? 0) + 1;
    });
  }
  return Object.fromEntries(Object.entries(counts).filter(([, count]) => count > 0));
}

function prepareMain(raw: RawRows, options: NormalizedOptions): Prepared {
  if (!raw.rows.length) {
    throw new Error(options.missingPolicy === 'complete'
      ? 'No complete rows remain. Choose another missing-data policy or fill in the missing values.'
      : 'No rows have a numeric target value.');
  }
  const { y, xRows } = imputeFromTraining(raw.rows, options);
  return {
    y, xRows,
    sourceIndices: raw.rows.map((row) => row.sourceIndex),
    nOriginal: raw.nOriginal,
    droppedRows: raw.nOriginal - raw.rows.length,
    imputed: options.missingPolicy === 'mean' ? countImputed(raw.rows, options.predictors) : {},
  };
}

function predictionMetrics(predictions: PredictionRow[]): { rmse: number; mae: number; rSquared: number | null } {
  if (!predictions.length) return { rmse: 0, mae: 0, rSquared: null };
  const squared = predictions.reduce((total, row) => total + row.residual * row.residual, 0);
  const absolute = predictions.reduce((total, row) => total + Math.abs(row.residual), 0);
  const mean = predictions.reduce((total, row) => total + row.observed, 0) / predictions.length;
  const sst = predictions.reduce((total, row) => total + (row.observed - mean) ** 2, 0);
  return {
    rmse: Math.sqrt(squared / predictions.length),
    mae: absolute / predictions.length,
    rSquared: sst > 1e-12 ? 1 - squared / sst : null,
  };
}

/** Deterministic Fisher-Yates shuffle order for fixed-seed checks. */
export function seededOrder(length: number, seed: number): number[] {
  const order = Array.from({ length }, (_, index) => index);
  let state = (Number(seed) >>> 0) || 1;
  const next = (): number => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(next() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

/** Fits on the training rows only, fills their missing cells with training means, and predicts the test rows. */
function fitSplitPredictions({ rows, trainIndexes, testIndexes, options }: { rows: RawRow[]; trainIndexes: number[]; testIndexes: number[]; options: NormalizedOptions }): PredictionRow[] {
  const trainRows = trainIndexes.map((index) => rows[index]);
  const testRows = testIndexes.map((index) => rows[index]);
  const trained = imputeFromTraining(trainRows, options);
  const coreOptions: CoreOptions = {
    names: options.predictors, includeIntercept: options.includeIntercept,
    confidence: options.confidence, robust: options.robust,
  };
  const fitted = fitCore(trained.y, trained.xRows, coreOptions);
  return testRows.map((row) => {
    const xs = row.xs.map((value, index) => (value === null ? trained.means[index] : value)) as number[];
    const predicted = predictWithBeta(fitted.beta, options.includeIntercept, xs);
    return { sourceIndex: row.sourceIndex, observed: row.y, predicted, residual: row.y - predicted };
  });
}

function crossValidate(raw: RawRows, options: NormalizedOptions): { value: CrossValidationResult | null; warning: string } {
  const { folds, predictors, includeIntercept, target } = options;
  if (folds === 0) return { value: null, warning: '' };
  const n = raw.rows.length;
  const terms = predictors.length + (includeIntercept ? 1 : 0);
  const largestTestFold = Math.ceil(n / folds);
  if (folds < 2 || n - largestTestFold <= terms) {
    return { value: null, warning: `Not enough rows for ${folds}-fold cross-validation (${n} rows for ${terms} terms).` };
  }
  const order = options.holdoutMode === 'random' ? seededOrder(n, options.seed) : Array.from({ length: n }, (_, i) => i);
  const predictions: PredictionRow[] = [];
  try {
    for (let fold = 0; fold < folds; fold += 1) {
      const train: number[] = [];
      const test: number[] = [];
      order.forEach((rowIndex, position) => (position % folds === fold ? test : train).push(rowIndex));
      if (!test.length) continue;
      predictions.push(...fitSplitPredictions({ rows: raw.rows, trainIndexes: train, testIndexes: test, options }));
    }
  } catch (error) {
    return { value: null, warning: `Cross-validation did not run for ${target}: ${error instanceof Error ? error.message : String(error)}` };
  }
  return { value: { folds, ...predictionMetrics(predictions), predictions, mode: options.holdoutMode, ...(options.holdoutMode === 'random' ? { seed: options.seed } : {}) }, warning: '' };
}

function holdoutCheck(raw: RawRows, options: NormalizedOptions): HoldoutResult | null {
  const { holdoutPercent, predictors, includeIntercept } = options;
  if (holdoutPercent <= 0) return null;
  const n = raw.rows.length;
  const testN = Math.max(1, Math.round((n * holdoutPercent) / 100));
  const trainN = n - testN;
  const terms = predictors.length + (includeIntercept ? 1 : 0);
  if (trainN <= terms) {
    throw new Error(`With ${n} rows, a ${holdoutPercent}% holdout leaves ${trainN} training rows for ${terms} terms. Lower the holdout share or add rows.`);
  }
  const order = options.holdoutMode === 'random' ? seededOrder(n, options.seed) : Array.from({ length: n }, (_, i) => i);
  const train = order.slice(0, trainN);
  const test = order.slice(trainN);
  const predictions = fitSplitPredictions({ rows: raw.rows, trainIndexes: train, testIndexes: test, options }).sort((a, b) => a.sourceIndex - b.sourceIndex);
  return {
    trainN, testN, ...predictionMetrics(predictions), predictions,
    mode: options.holdoutMode,
    ...(options.holdoutMode === 'random' ? { seed: options.seed } : {}),
  };
}

function buildRows(prepared: Prepared, core: CoreFit): RowDiagnostic[] {
  const n = prepared.y.length;
  const outlierCutoff = 4 / n;
  const leverageCutoff = (2 * core.rank) / n;
  return core.residuals.map((residual, index) => {
    const standardizedResidual = core.standardizedResiduals[index];
    const cooksDistance = core.cooks[index];
    const leverage = core.leverage[index];
    return {
      sourceIndex: prepared.sourceIndices[index],
      inputs: prepared.xRows[index],
      observed: prepared.y[index],
      fitted: core.fitted[index],
      residual,
      leverage,
      standardizedResidual,
      cooksDistance,
      outlier: (standardizedResidual !== null && Math.abs(standardizedResidual) > 3) || cooksDistance > outlierCutoff,
      highLeverage: leverage > leverageCutoff,
    };
  });
}

interface WarningInput {
  prepared: Prepared;
  options: NormalizedOptions;
  core: CoreFit;
  rows: RowDiagnostic[];
  cvWarning: string;
  cvRan: boolean;
}

function collectWarnings(input: WarningInput): string[] {
  const { prepared, options, core, rows, cvWarning, cvRan } = input;
  const warnings = [...core.warnings];
  if (prepared.droppedRows > 0) {
    warnings.push(options.missingPolicy === 'mean'
      ? `Dropped ${prepared.droppedRows} row${prepared.droppedRows === 1 ? '' : 's'} with a missing target value.`
      : `Dropped ${prepared.droppedRows} row${prepared.droppedRows === 1 ? '' : 's'} with missing values in the selected columns.`);
  }
  const filled = Object.entries(prepared.imputed);
  if (filled.length) {
    const details = filled.map(([name, count]) => [name, ' (', count, ')'].join('')).join(', ');
    const trainOnly = options.folds > 0 || options.holdoutPercent > 0
      ? ' For holdout and cross-validation, the means are computed from the training rows only.'
      : '';
    warnings.push(`Filled missing predictor values with the column mean: ${details}.${trainOnly}`);
  }
  if (prepared.y.length < 10) warnings.push(`Only ${prepared.y.length} rows were used; the estimates may be unstable.`);
  const flagged = rows.filter((row) => row.outlier || row.highLeverage).length;
  if (flagged) {
    const noun = flagged === 1 ? 'row is' : 'rows are';
    const check = flagged === 1 ? 'it' : 'them';
    warnings.push(`${flagged} ${noun} flagged for a large residual or high influence. Check ${check} before using the model.`);
  }
  if (cvWarning) warnings.push(cvWarning);
  if (options.folds > 0 && cvRan) {
    warnings.push(options.holdoutMode === 'random'
      ? `Cross-validation folds and holdout use a fixed-seed random row order (seed ${options.seed}).`
      : 'Cross-validation folds are assigned by row order (row 1, row 2, ... repeating).');
  } else if (options.holdoutPercent > 0 && options.holdoutMode === 'random') {
    warnings.push(`Holdout rows were chosen with a fixed-seed random shuffle (seed ${options.seed}).`);
  }
  warnings.push('Rows with a missing target value are excluded before the holdout and cross-validation splits.');
  return warnings;
}

function fitRegression(table: DataTable, rawOptions: RegressionOptions): RegressionResult {
  const options = normalizeOptions(table, rawOptions);
  const raw = readRawRows(table, options);
  const prepared = prepareMain(raw, options);
  const core = fitCore(prepared.y, prepared.xRows, {
    names: options.predictors, includeIntercept: options.includeIntercept,
    confidence: options.confidence, robust: options.robust,
  });
  const rows = buildRows(prepared, core);
  const holdout = holdoutCheck(raw, options);
  const cv = crossValidate(raw, options);
  const warnings = collectWarnings({ prepared, options, core, rows, cvWarning: cv.warning, cvRan: cv.value !== null });
  const charts = {
    actualVsFitted: rows.map((row) => ({ x: row.fitted, y: row.observed })),
    residualsVsFitted: rows.map((row) => ({ x: row.fitted, y: row.residual })),
    residualsVsIndex: rows.map((row) => ({ x: row.sourceIndex, y: row.residual })),
  };
  const draft: RegressionResult = {
    target: options.target,
    predictors: options.predictors,
    n: prepared.y.length,
    nOriginal: prepared.nOriginal,
    droppedRows: prepared.droppedRows,
    imputed: prepared.imputed,
    includeIntercept: options.includeIntercept,
    confidence: options.confidence,
    errorType: options.robust ? 'HC3' : 'classical',
    dfResidual: core.df,
    rank: core.rank,
    rSquared: core.rSquared,
    adjustedRSquared: core.adjustedRSquared,
    residualStandardError: core.residualStandardError,
    rmse: core.rmse,
    mae: core.mae,
    meanObserved: core.meanObserved,
    coefficients: core.coefficients,
    rows,
    charts,
    holdout,
    crossValidation: cv.value,
    warnings,
    interpretation: [],
  };
  return { ...draft, interpretation: interpretRegression(draft) };
}

/** Fit a regression and return the full result with all diagnostics. Throws a readable Error on bad input. */
export function fitOls(table: DataTable, options: RegressionOptions): RegressionResult {
  return fitRegression(table, options);
}

/** Same as fitOls, with errors returned as data so screens do not need try/catch around user input. */
export function runRegression(table: DataTable, options: RegressionOptions): RegressionOutcome {
  try {
    return { ok: true, result: fitRegression(table, options) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
