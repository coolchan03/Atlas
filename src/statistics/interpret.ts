/** Plain-English interpretation built only from computed numbers. No model or guesswork is used. */
import type { RegressionResult } from './types';

/** Compact number formatting that keeps small values readable without trailing zero noise. */
export function formatStat(value: number, digits = 4): string {
  if (!Number.isFinite(value)) return 'not available';
  if (value === 0) return '0';
  const absolute = Math.abs(value);
  if (absolute >= 1e7 || absolute < 1e-4) return value.toExponential(2);
  const rounded = Number(value.toFixed(digits));
  return String(rounded === 0 ? 0 : rounded);
}

const pText = (p: number | null): string => {
  if (p === null || !Number.isFinite(p)) return 'p not available';
  return p < 0.001 ? 'p < 0.001' : `p = ${formatStat(p, 3)}`;
};

const percentText = (fraction: number): string => `${formatStat(fraction * 100, 1)}%`;

/** Interpretation lines for the results card and exported reports. */
export function interpretRegression(result: RegressionResult): string[] {
  const lines: string[] = [];
  lines.push(`The model explains ${percentText(result.rSquared)} of the variation in ${result.target} (R² = ${formatStat(result.rSquared)}, adjusted R² = ${formatStat(result.adjustedRSquared)}; n = ${result.n}).`);
  const aliased = result.coefficients.filter((term) => term.aliased);
  for (const term of result.coefficients) {
    if (term.name === '(Intercept)' || term.aliased) continue;
    const direction = term.estimate >= 0 ? 'an increase' : 'a decrease';
    const low = term.ciLower === null ? 'not available' : formatStat(term.ciLower);
    const high = term.ciUpper === null ? 'not available' : formatStat(term.ciUpper);
    const interval = `${percentText(result.confidence)} CI ${low} to ${high}`;
    lines.push(`For each 1-unit higher ${term.name}, ${result.target} is associated on average with ${direction} of ${formatStat(Math.abs(term.estimate))} (${interval}, ${pText(term.pValue)}), holding the other predictors fixed.`);
  }
  for (const term of aliased) {
    if (term.name === '(Intercept)') continue;
    lines.push(`${term.name} could not be estimated because it is constant or collinear with other terms; its coefficient is set to 0.`);
  }
  lines.push(`Residual standard error: ${formatStat(result.residualStandardError)} on ${result.dfResidual} degrees of freedom. RMSE ${formatStat(result.rmse)}; MAE ${formatStat(result.mae)}.`);
  lines.push(result.errorType === 'classical'
    ? 'Standard errors use the classical OLS (homoskedastic) formula.'
    : 'Standard errors are heteroskedasticity-robust (HC3).');
  if (result.holdout) {
    const h = result.holdout;
    const r2 = h.rSquared === null ? '' : `, R² ${formatStat(h.rSquared)}`;
    lines.push(`Holdout check: the model was fitted on the first ${h.trainN} rows and tested on the last ${h.testN} rows. Test RMSE ${formatStat(h.rmse)}, MAE ${formatStat(h.mae)}${r2}.`);
  }
  if (result.crossValidation) {
    const cv = result.crossValidation;
    const r2 = cv.rSquared === null ? '' : `, R² ${formatStat(cv.rSquared)}`;
    lines.push(`${cv.folds}-fold cross-validation: RMSE ${formatStat(cv.rmse)}, MAE ${formatStat(cv.mae)}${r2}.`);
  }
  const flagged = result.rows.filter((row) => row.outlier || row.highLeverage);
  if (flagged.length) {
    const listed = flagged.slice(0, 3).map((row) => `row ${row.sourceIndex}`).join(', ');
    lines.push(`${flagged.length} row${flagged.length === 1 ? ' is' : 's are'} flagged for a large residual or high influence (${listed}${flagged.length > 3 ? ', and more' : ''}). Check these rows before using the model.`);
  }
  return lines;
}
