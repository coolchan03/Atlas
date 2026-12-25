/** CSV and Excel workbook contents for regression results. Pure builders; saving lives in exportFiles.ts. */
import type { CellValue, SheetInput } from '../documents/officeCreate';
import { csvCell } from '../workflows/statement';
import { formatStat } from './interpret';
import type { RegressionResult } from './types';

const optional = (value: number | null): number | string => (value === null || !Number.isFinite(value) ? '' : value);
const csvNum = (value: number, digits = 6): string => formatStat(value, digits);
const csvOptional = (value: number | null): string => (value === null || !Number.isFinite(value) ? '' : csvNum(value));

function summaryRows(result: RegressionResult): Array<[string, CellValue]> {
  const rows: Array<[string, CellValue]> = [
    ['Target', result.target],
    ['Predictors', result.predictors.join(', ')],
    ['Rows used', result.n],
    ['Rows pasted', result.nOriginal],
    ['Rows dropped', result.droppedRows],
    ['Imputed values', Object.entries(result.imputed).map(([name, count]) => `${name} (${count})`).join(', ') || 'none'],
    ['Intercept', result.includeIntercept ? 'yes' : 'no'],
    ['Error type', result.errorType === 'classical' ? 'Classical OLS' : 'HC3 robust'],
    ['Confidence level', `${formatStat(result.confidence * 100, 1)}%`],
    ['Terms estimated', result.rank],
    ['Residual degrees of freedom', result.dfResidual],
    ['R squared', result.rSquared],
    ['Adjusted R squared', result.adjustedRSquared],
    ['Residual standard error', result.residualStandardError],
    ['RMSE', result.rmse],
    ['MAE', result.mae],
    ['Mean observed', result.meanObserved],
  ];
  if (result.crossValidation) {
    rows.push(['Cross-validation folds', result.crossValidation.folds]);
    rows.push(['Cross-validation RMSE', result.crossValidation.rmse]);
    rows.push(['Cross-validation MAE', result.crossValidation.mae]);
    rows.push(['Cross-validation R squared', optional(result.crossValidation.rSquared)]);
  }
  if (result.holdout) {
    rows.push(['Holdout split order', result.holdout.mode === 'random' ? `random (seed ${result.holdout.seed ?? 42})` : 'last rows']);
    rows.push(['Holdout train rows', result.holdout.trainN]);
    rows.push(['Holdout test rows', result.holdout.testN]);
    rows.push(['Holdout RMSE', result.holdout.rmse]);
    rows.push(['Holdout MAE', result.holdout.mae]);
    rows.push(['Holdout R squared', optional(result.holdout.rSquared)]);
  }
  for (const warning of result.warnings) rows.push(['Warning', warning]);
  for (const line of result.interpretation) rows.push(['Interpretation', line]);
  return rows;
}

/** One readable CSV with Summary, Coefficients and Predictions sections (blank lines between sections). */
export function statisticsCsv(result: RegressionResult): string {
  const lines: Array<Array<string | number>> = [];
  lines.push(['Summary', 'Value']);
  for (const [label, value] of summaryRows(result)) lines.push([label, typeof value === 'number' ? csvNum(value) : String(value)]);
  lines.push([]);
  lines.push(['Coefficients']);
  lines.push(['Term', 'Estimate', 'Std Error', 'CI Lower', 'CI Upper', 't', 'p', 'Aliased']);
  for (const term of result.coefficients) {
    lines.push([term.name, csvNum(term.estimate), csvOptional(term.stdError), csvOptional(term.ciLower), csvOptional(term.ciUpper),
      csvOptional(term.tStatistic), csvOptional(term.pValue), term.aliased ? 'yes' : 'no']);
  }
  lines.push([]);
  lines.push(['Predictions']);
  lines.push(['Row', ...result.predictors, result.target, 'Fitted', 'Residual', 'Leverage', 'Standardized residual', 'Cooks distance', 'Outlier', 'High leverage']);
  for (const row of result.rows) {
    lines.push([row.sourceIndex, ...row.inputs.map((value) => csvNum(value, 8)), csvNum(row.observed, 8), csvNum(row.fitted, 8), csvNum(row.residual, 8), csvNum(row.leverage), 
      csvOptional(row.standardizedResidual), csvNum(row.cooksDistance), row.outlier ? 'yes' : 'no', row.highLeverage ? 'yes' : 'no']);
  }
  lines.push([]);
  lines.push(['Chart data', 'X', 'Y']);
  const chartRow = (label: string, point: { x: number; y: number }) => lines.push([label, csvNum(point.x), csvNum(point.y)]);
  for (const point of result.charts.actualVsFitted) chartRow('actual vs fitted', point);
  for (const point of result.charts.residualsVsFitted) chartRow('residuals vs fitted', point);
  for (const point of result.charts.residualsVsIndex) chartRow('residuals vs row', point);
  return `${lines.map((line) => line.map(csvCell).join(',')).join('\n')}\n`;
}

/** Sheets for an Excel workbook: Summary, Coefficients, Data and Charts. */
export function statisticsXlsxSheets(result: RegressionResult): SheetInput[] {
  const summary: CellValue[][] = [['Metric', 'Value'], ...summaryRows(result).map(([label, value]) => [label, value])];
  const coefficients: CellValue[][] = [
    ['Term', 'Estimate', 'Std Error', 'CI Lower', 'CI Upper', 't', 'p', 'Aliased'],
    ...result.coefficients.map((term) => [term.name, term.estimate, optional(term.stdError), optional(term.ciLower),
      optional(term.ciUpper), optional(term.tStatistic), optional(term.pValue), term.aliased ? 'yes' : 'no'] as CellValue[]),
  ];
  const data: CellValue[][] = [
    ['Row', ...result.predictors, result.target, 'Fitted', 'Residual', 'Leverage', 'Standardized residual', 'Cooks distance', 'Outlier', 'High leverage'],
    ...result.rows.map((row) => [row.sourceIndex, ...row.inputs, row.observed, row.fitted, row.residual,
      row.leverage, optional(row.standardizedResidual), row.cooksDistance, row.outlier ? 'yes' : 'no',
      row.highLeverage ? 'yes' : 'no'] as CellValue[]),
  ];
  const charts: CellValue[][] = [
    ['Chart', 'X', 'Y'],
    ...result.charts.actualVsFitted.map((point) => ['actual vs fitted', point.x, point.y]),
    ...result.charts.residualsVsFitted.map((point) => ['residuals vs fitted', point.x, point.y]),
    ...result.charts.residualsVsIndex.map((point) => ['residuals vs row', point.x, point.y]),
  ];
  return [
    { name: 'Summary', rows: summary },
    { name: 'Coefficients', rows: coefficients },
    { name: 'Data', rows: data },
    { name: 'Charts', rows: charts },
  ];
}
