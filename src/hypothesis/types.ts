/** Shared types for Hypothesis Lab (S3-02). Pure data; no network, broker or trade code lives here. */

export type HypothesisKind = 'trading' | 'macro' | 'valuation';
export type BaselineKind = 'naive' | 'moving_average' | 'linear' | 'ridge' | 'logistic';
export type ColumnType = 'number' | 'date' | 'text';

export interface ProtocolDraft {
  title: string;
  kind: HypothesisKind;
  hypothesis: string;
  prediction: string;
  population: string;
  timePeriod: string;
  dataSources: string;
  baseline: BaselineKind;
  successCriteria: string;
}

export interface Protocol extends ProtocolDraft {
  id: string;
  version: number;
  createdAt: string;
  lockedAt: string;
  /** Set when a locked protocol was changed after an evaluation existed. */
  revisedFrom?: string;
}

export interface DataSourceMeta {
  source: string;
  license: string;
  asOf: string;
  revision: string;
  retrievedAt: string;
}

export interface DatasetColumn {
  name: string;
  type: ColumnType;
  missing: number;
  min?: number;
  max?: number;
}

export type Cell = string | number | null;
export type DataRow = Record<string, Cell>;

export interface ParsedDataset {
  columns: DatasetColumn[];
  rows: DataRow[];
  rowCount: number;
  hash: string;
  warnings: string[];
  source: DataSourceMeta;
  rawHeader: string[];
}

export interface EvalConfig {
  target: string;
  features: string[];
  dateColumn?: string;
  availabilityColumn?: string;
  baseline: BaselineKind;
  trainFraction: number;
  validationFraction: number;
  walkForward: boolean;
  movingAverageWindow: number;
  ridgeAlpha: number;
  costBps: number;
  slippageBps: number;
}

export interface RegressionMetrics {
  count: number;
  mae?: number;
  rmse?: number;
  mape?: number;
  directionalAccuracy?: number;
  intervalCoverage?: number;
  meanIntervalWidth?: number;
}

export interface ClassificationMetrics {
  count: number;
  accuracy: number;
  brierScore: number;
  calibrationError: number;
  positiveRate: number;
  predictedPositiveRate: number;
}

export interface TradingMetrics {
  netReturn: number;
  benchmarkReturn: number;
  maxDrawdown: number;
  sharpe: number;
  turnover: number;
  trades: number;
  periods: number;
  costBps: number;
  slippageBps: number;
}

export interface PredictionRow {
  index: number;
  date?: string;
  actual: number;
  predicted: number;
  lower?: number;
  upper?: number;
  probability?: number;
}

export interface SplitReport {
  name: 'train' | 'validation' | 'holdout';
  from: number;
  to: number;
  regression?: RegressionMetrics;
  classification?: ClassificationMetrics;
  predictions: PredictionRow[];
}

export interface SensitivityRow {
  label: string;
  netReturn?: number;
  rmse?: number;
  value?: number;
  unit?: string;
}

export interface ResearchManifest {
  protocolId: string;
  protocolVersion: number;
  baseline: BaselineKind;
  dataHash: string;
  rowCount: number;
  config: EvalConfig;
  appVersion: string;
  engineVersion: string;
  evaluatedAt: string;
  platform: string;
  source: DataSourceMeta;
  warnings: string[];
}

export interface EvaluationResult {
  ok: boolean;
  error?: string;
  baseline: BaselineKind;
  targetKind: 'regression' | 'classification';
  splits: SplitReport[];
  trading?: TradingMetrics;
  sensitivity: SensitivityRow[];
  warnings: string[];
  report: string;
  manifest?: ResearchManifest;
  failedHypothesis?: boolean;
}

export interface ProtocolTemplate {
  id: string;
  kind: HypothesisKind;
  title: string;
  draft: ProtocolDraft;
}

export interface LeakageCheck {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

export interface PreparedSeries {
  ok: boolean;
  error?: string;
  rows: Array<{ index: number; date?: string; actual: number; features: number[]; availability?: number }>;
  warnings: string[];
  targetKind: 'regression' | 'classification';
}
