/** Shared types for the analysis workflows used by Statistics and Hypothesis Lab. */
import type { ChartPoint, DataTable } from './types';

export type AnalysisKind = 'descriptive' | 'two-sample' | 'paired' | 'correlation' | 'anova';
export type CorrelationMethod = 'pearson' | 'spearman';
export type VarianceChoice = 'auto' | 'classic' | 'welch';

export interface AnalysisGroupInput {
  name: string;
  values: number[];
}

export interface GroupSummary {
  name: string;
  n: number;
  mean: number;
  sd: number;
  se: number;
  min: number;
  q1: number;
  median: number;
  q3: number;
  max: number;
  ciLower: number;
  ciUpper: number;
}

export interface AnalysisMetric {
  label: string;
  value: string;
  /** Numeric value kept for exports and tests when useful. */
  numeric?: number;
}

export interface AnalysisStatistic {
  label: string;
  statistic: number;
  df: number | [number, number];
  pValue: number;
  significant: boolean;
  estimate?: number;
  ciLower?: number;
  ciUpper?: number;
}

export interface AnalysisEffect {
  label: string;
  value: number;
  text: string;
}

export interface AnalysisChartScatter {
  type: 'scatter' | 'timeSeries' | 'residual';
  testID: string;
  title: string;
  xLabel: string;
  yLabel: string;
  points: ChartPoint[];
  fitLine?: ChartPoint[];
  fitLabel?: string;
  band?: Array<{ x: number; lower: number; upper: number }>;
  referenceY?: number;
  highlight?: boolean[];
}

export interface AnalysisChartInterval {
  type: 'interval';
  testID: string;
  title: string;
  xLabel: string;
  intervals: Array<{ label: string; estimate: number; lower: number; upper: number }>;
  referenceX?: number;
}

export type AnalysisChart = AnalysisChartScatter | AnalysisChartInterval;

export interface AnalysisResult {
  kind: AnalysisKind;
  testName: string;
  summary: string;
  alpha: number;
  confidence: number;
  groups: GroupSummary[];
  metrics: AnalysisMetric[];
  statistic: AnalysisStatistic | null;
  effect: AnalysisEffect | null;
  decision: string;
  assumptions: string[];
  warnings: string[];
  interpretation: string[];
  charts: AnalysisChart[];
}

export type AnalysisOutcome =
  | { ok: true; result: AnalysisResult }
  | { ok: false; error: string };

export interface TableAnalysisConfig {
  kind: AnalysisKind;
  /** Numeric value columns for descriptive summaries. */
  columns?: string[];
  valueColumn?: string;
  secondValueColumn?: string;
  groupColumn?: string;
  xColumn?: string;
  yColumn?: string;
  method?: CorrelationMethod;
  variance?: VarianceChoice;
  confidence?: number;
  /** Optional group names for a two-group comparison when a column has more than two groups. */
  firstGroup?: string;
  secondGroup?: string;
}

export interface AnalysisEngineInput {
  table: DataTable;
  config: TableAnalysisConfig;
}
