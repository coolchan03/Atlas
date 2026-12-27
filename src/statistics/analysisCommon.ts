/** Shared helpers for the analysis engines: confidence checks, formatting and chart scaffolding. */
import type { AnalysisChart, AnalysisGroupInput, GroupSummary } from './analysisTypes';
import { summarize } from './analysisMath';
import { formatStat } from './interpret';

export const EPS = 1e-12;
const MAX_CONFIDENCE = 0.99;
const MIN_CONFIDENCE = 0.5;

export function checkedConfidence(value: number | undefined): number | string {
  const confidence = value ?? 0.95;
  if (!(confidence >= MIN_CONFIDENCE && confidence <= MAX_CONFIDENCE)) return 'Confidence must be between 50% and 99%, for example 95%.';
  return confidence;
}

export const pText = (p: number): string => (p < 0.001 ? 'p < 0.001' : `p = ${formatStat(p, 4)}`);
export const pct = (value: number): string => `${formatStat(value * 100, 1)}%`;
export const ciText = (level: number, lower: number, upper: number): string => `${pct(level)} CI ${formatStat(lower)} to ${formatStat(upper)}`;
export const significantText = (significant: boolean): string => (significant ? 'statistically significant' : 'not statistically significant');

export function effectText(value: number): string {
  const size = Math.abs(value);
  if (size < 0.2) return 'negligible';
  if (size < 0.5) return 'small';
  if (size < 0.8) return 'medium';
  return 'large';
}

export function groupSummaryList(input: { groups: AnalysisGroupInput[]; confidence: number }): GroupSummary[] {
  return input.groups.map((group) => summarize({ name: group.name, values: group.values, confidence: input.confidence }));
}

export function intervalChart(input: { testID: string; title: string; xLabel: string; summaries: GroupSummary[] }): AnalysisChart {
  return {
    type: 'interval', testID: input.testID, title: input.title, xLabel: input.xLabel,
    intervals: input.summaries.map((group) => ({ label: group.name, estimate: group.mean, lower: group.ciLower, upper: group.ciUpper })),
  };
}
