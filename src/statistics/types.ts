/** Shared types for the statistics mini app: parsed tables, regression options and computed results. */
export interface DataTable {
  /** Column names from the first row. */
  columns: string[];
  /** Raw cell text, one row per data row. Empty text means missing. */
  rows: string[][];
}

export type MissingPolicy = 'complete' | 'mean';
export type HoldoutMode = 'tail' | 'random';
export type RobustType = 'classical' | 'HC0' | 'HC1' | 'HC3';

export interface RegressionOptions {
  /** Column to explain (the dependent variable). */
  target: string;
  /** One or more columns used to explain the target. */
  predictors: string[];
  /** Include a constant term. Default true. */
  includeIntercept?: boolean;
  /** Complete rows only, or fill missing predictor cells with the column mean. Default complete. */
  missingPolicy?: MissingPolicy;
  /** Confidence level for intervals, for example 0.95. Default 0.95. */
  confidence?: number;
  /** Use heteroskedasticity-robust HC3 standard errors instead of classical OLS errors. Default false. */
  robust?: boolean;
  /** Number of cross-validation folds. 0 turns it off. Default 5. */
  folds?: number;
  /** Share of rows held out for a test check (0 turns it off). Default 0. */
  holdoutPercent?: number;
  /** Tail keeps the last rows for the holdout; random shuffles rows for holdout and folds with a fixed seed. */
  holdoutMode?: HoldoutMode;
  /** Whole-number seed for the fixed-seed random row order. Default 42. */
  seed?: number;
}

export interface CoefficientResult {
  name: string;
  estimate: number;
  stdError: number | null;
  ciLower: number | null;
  ciUpper: number | null;
  tStatistic: number | null;
  pValue: number | null;
  /** True when the term was left out because it is constant or collinear with other terms. */
  aliased: boolean;
}

export interface RowDiagnostic {
  /** Row number in the pasted data, starting at 1 (the header is not counted). */
  sourceIndex: number;
  /** The used predictor values, in result.predictors order. */
  inputs: number[];
  observed: number;
  fitted: number;
  residual: number;
  leverage: number;
  standardizedResidual: number | null;
  cooksDistance: number;
  outlier: boolean;
  highLeverage: boolean;
}

export interface PredictionRow {
  sourceIndex: number;
  observed: number;
  predicted: number;
  residual: number;
}

export interface HoldoutResult {
  trainN: number;
  testN: number;
  rmse: number;
  mae: number;
  rSquared: number | null;
  predictions: PredictionRow[];
  mode?: HoldoutMode;
  seed?: number;
}

export interface CrossValidationResult {
  folds: number;
  rmse: number;
  mae: number;
  rSquared: number | null;
  predictions: PredictionRow[];
  mode?: HoldoutMode;
  seed?: number;
}

export interface ChartPoint {
  x: number;
  y: number;
  /** Optional short label shown when the point is selected. */
  label?: string;
}

export interface ChartData {
  actualVsFitted: ChartPoint[];
  residualsVsFitted: ChartPoint[];
  residualsVsIndex: ChartPoint[];
}

export interface RegressionResult {
  target: string;
  predictors: string[];
  /** Rows used in the fit. */
  n: number;
  /** Data rows pasted (without the header). */
  nOriginal: number;
  droppedRows: number;
  imputed: Record<string, number>;
  includeIntercept: boolean;
  confidence: number;
  errorType: RobustType;
  dfResidual: number;
  /** Number of estimable terms (excluding aliased terms). */
  rank: number;
  rSquared: number;
  adjustedRSquared: number;
  residualStandardError: number;
  rmse: number;
  mae: number;
  meanObserved: number;
  coefficients: CoefficientResult[];
  rows: RowDiagnostic[];
  charts: ChartData;
  holdout: HoldoutResult | null;
  crossValidation: CrossValidationResult | null;
  warnings: string[];
  /** Plain-English sentences built only from the computed numbers. */
  interpretation: string[];
}

export type RegressionOutcome =
  | { ok: true; result: RegressionResult }
  | { ok: false; error: string };
