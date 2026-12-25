/** Preparing pasted data, fitting the OLS model, holdout and cross-validation checks. */
import { fitCore, predictWithBeta, type CoreFit, type CoreOptions } from './core';
import { interpretRegression } from './interpret';
import { parseNumberCell } from './parse';
import type {
  CrossValidationResult, DataTable, HoldoutResult, MissingPolicy, PredictionRow, RegressionOptions,
  RegressionOutcome, RegressionResult, RowDiagnostic,
} from './types';

interface Prepared {
  y: number[];
  xRows: number[][];
  sourceIndices: number[];
  nOriginal: number;
  droppedRows: number;
  imputed: Record<string, number>;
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

function checkedNumbers(options: RegressionOptions): { missingPolicy: MissingPolicy; confidence: number; folds: number; holdoutPercent: number } {
  const missingPolicy = options.missingPolicy ?? 'complete';
  if (missingPolicy !== 'complete' && missingPolicy !== 'mean') throw new Error('Unknown missing-data policy.');
  const confidence = options.confidence ?? 0.95;
  if (!(confidence > 0.5 && confidence < 1)) throw new Error('Confidence must be between 50% and 100%, for example 95%.');
  const folds = options.folds ?? 5;
  if (!Number.isInteger(folds) || (folds !== 0 && (folds < 2 || folds > 10))) throw new Error('Cross-validation folds must be 0 (off) or a whole number from 2 to 10.');
  const holdoutPercent = options.holdoutPercent ?? 0;
  if (!(holdoutPercent >= 0 && holdoutPercent <= 80)) throw new Error('Holdout share must be between 0% and 80%.');
  return { missingPolicy, confidence, folds, holdoutPercent };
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

function prepareData(table: DataTable, options: NormalizedOptions): Prepared {
  const targetIndex = table.columns.indexOf(options.target);
  const predictorIndexes = options.predictors.map((name) => table.columns.indexOf(name));
  const rawRows = table.rows.map((row, index) => ({
    sourceIndex: index + 1,
    y: readCell(row[targetIndex], options.target, index + 1),
    xs: predictorIndexes.map((columnIndex) => readCell(row[columnIndex], table.columns[columnIndex], index + 1)),
  }));
  const withTarget = rawRows.filter((row) => row.y !== null);
  let kept = withTarget;
  const imputed: Record<string, number> = {};
  if (options.missingPolicy === 'complete') {
    kept = withTarget.filter((row) => row.xs.every((value) => value !== null));
  } else {
    const means = options.predictors.map((name, index) => {
      const values = withTarget.map((row) => row.xs[index]).filter((value): value is number => value !== null);
      if (!values.length) throw new Error(`Predictor "${name}" has no numeric values to fill missing cells with.`);
      return values.reduce((total, value) => total + value, 0) / values.length;
    });
    options.predictors.forEach((name) => { imputed[name] = 0; });
    kept = withTarget.map((row) => ({
      ...row,
      xs: row.xs.map((value, column) => {
        if (value !== null) return value;
        imputed[options.predictors[column]] += 1;
        return means[column];
      }),
    }));
  }
  if (!kept.length) {
    throw new Error(options.missingPolicy === 'complete'
      ? 'No complete rows remain. Choose another missing-data policy or fill in the missing values.'
      : 'No rows have a numeric target value.');
  }
  return {
    y: kept.map((row) => row.y as number),
    xRows: kept.map((row) => row.xs as number[]),
    sourceIndices: kept.map((row) => row.sourceIndex),
    nOriginal: table.rows.length,
    droppedRows: table.rows.length - kept.length,
    imputed: Object.fromEntries(Object.entries(imputed).filter(([, count]) => count > 0)),
  };
}

function crossValidate(prepared: Prepared, options: NormalizedOptions): { value: CrossValidationResult | null; warning: string } {
  const { folds, predictors, includeIntercept, confidence, robust, target } = options;
  if (folds === 0) return { value: null, warning: '' };
  const n = prepared.y.length;
  const terms = predictors.length + (includeIntercept ? 1 : 0);
  const largestTestFold = Math.ceil(n / folds);
  if (folds < 2 || n - largestTestFold <= terms) {
    return { value: null, warning: `Not enough rows for ${folds}-fold cross-validation (${n} rows for ${terms} terms).` };
  }
  const coreOptions: CoreOptions = { names: predictors, includeIntercept, confidence, robust };
  const predictions: PredictionRow[] = [];
  try {
    for (let fold = 0; fold < folds; fold += 1) {
      const train: number[] = [];
      const test: number[] = [];
      for (let i = 0; i < n; i += 1) (i % folds === fold ? test : train).push(i);
      if (!test.length) continue;
      const fitted = fitCore(train.map((i) => prepared.y[i]), train.map((i) => prepared.xRows[i]), coreOptions);
      for (const index of test) {
        const predicted = predictWithBeta(fitted.beta, includeIntercept, prepared.xRows[index]);
        predictions.push({ sourceIndex: prepared.sourceIndices[index], observed: prepared.y[index], predicted, residual: prepared.y[index] - predicted });
      }
    }
  } catch (error) {
    return { value: null, warning: `Cross-validation did not run for ${target}: ${error instanceof Error ? error.message : String(error)}` };
  }
  return { value: { folds, ...predictionMetrics(predictions), predictions }, warning: '' };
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

function holdoutCheck(prepared: Prepared, options: NormalizedOptions): HoldoutResult | null {
  const { holdoutPercent, predictors, includeIntercept, confidence, robust } = options;
  if (holdoutPercent <= 0) return null;
  const n = prepared.y.length;
  const testN = Math.max(1, Math.round((n * holdoutPercent) / 100));
  const trainN = n - testN;
  const terms = predictors.length + (includeIntercept ? 1 : 0);
  if (trainN <= terms) {
    throw new Error(`With ${n} rows, a ${holdoutPercent}% holdout leaves ${trainN} training rows for ${terms} terms. Lower the holdout share or add rows.`);
  }
  const train = Array.from({ length: trainN }, (_, i) => i);
  const fitted = fitCore(train.map((i) => prepared.y[i]), train.map((i) => prepared.xRows[i]), {
    names: predictors, includeIntercept, confidence, robust,
  });
  const predictions: PredictionRow[] = [];
  for (let i = trainN; i < n; i += 1) {
    const predicted = predictWithBeta(fitted.beta, includeIntercept, prepared.xRows[i]);
    predictions.push({ sourceIndex: prepared.sourceIndices[i], observed: prepared.y[i], predicted, residual: prepared.y[i] - predicted });
  }
  return { trainN, testN, ...predictionMetrics(predictions), predictions };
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
    warnings.push(`Filled missing predictor values with the column mean: ${details}.`);
  }
  if (prepared.y.length < 10) warnings.push(`Only ${prepared.y.length} rows were used; the estimates may be unstable.`);
  const flagged = rows.filter((row) => row.outlier || row.highLeverage).length;
  if (flagged) {
    const noun = flagged === 1 ? 'row is' : 'rows are';
    const check = flagged === 1 ? 'it' : 'them';
    warnings.push(`${flagged} ${noun} flagged for a large residual or high influence. Check ${check} before using the model.`);
  }
  if (cvWarning) warnings.push(cvWarning);
  if (options.folds > 0 && cvRan) warnings.push('Cross-validation folds are assigned by row order (row 1, row 2, ... repeating).');
  return warnings;
}

function fitRegression(table: DataTable, rawOptions: RegressionOptions): RegressionResult {
  const options = normalizeOptions(table, rawOptions);
  const prepared = prepareData(table, options);
  const core = fitCore(prepared.y, prepared.xRows, {
    names: options.predictors, includeIntercept: options.includeIntercept,
    confidence: options.confidence, robust: options.robust,
  });
  const rows = buildRows(prepared, core);
  const holdout = holdoutCheck(prepared, options);
  const cv = crossValidate(prepared, options);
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
