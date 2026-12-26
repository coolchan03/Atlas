/** Shared presentation model for analysis results, used by Statistics and Hypothesis Lab. Pure. */
import type { AnalysisChart, AnalysisResult } from './analysisTypes';
import { formatStat } from './interpret';

export interface PresentationGroupRow {
  name: string;
  n: string;
  mean: string;
  sd: string;
  interval: string;
  median: string;
  range: string;
}

export interface AnalysisPresentation {
  testID: string;
  title: string;
  summary: string;
  decision: string;
  statisticLabel: string | null;
  statistic: string | null;
  pValue: string | null;
  estimate: string | null;
  interval: string | null;
  effect: string | null;
  metrics: Array<{ label: string; value: string }>;
  groups: PresentationGroupRow[];
  assumptions: string[];
  warnings: string[];
  interpretation: string[];
  charts: AnalysisChart[];
}

/** Plain p-value text without calling a small value zero. */
export function formatPValue(value: number): string {
  if (!Number.isFinite(value)) return 'not available';
  if (value < 0.0001) return '< 0.0001';
  return formatStat(value, 4);
}

const dfText = (df: number | [number, number]): string => (
  Array.isArray(df) ? `${formatStat(df[0], 0)}, ${formatStat(df[1], 2)}` : formatStat(df, 2)
);

const metricList = (result: AnalysisResult): Array<{ label: string; value: string }> => {
  const statistic = result.statistic;
  const rows: Array<{ label: string; value: string }> = [];
  if (statistic) {
    rows.push({ label: 'Statistic', value: formatStat(statistic.statistic) });
    rows.push({ label: 'Degrees of freedom', value: dfText(statistic.df) });
    rows.push({ label: 'p-value', value: formatPValue(statistic.pValue) });
    if (statistic.estimate !== undefined) rows.push({ label: 'Estimate', value: formatStat(statistic.estimate) });
    if (statistic.ciLower !== undefined && statistic.ciUpper !== undefined) {
      rows.push({ label: `${formatStat(result.confidence * 100, 0)}% interval`, value: `${formatStat(statistic.ciLower)} to ${formatStat(statistic.ciUpper)}` });
    }
  }
  if (result.effect) rows.push({ label: result.effect.label, value: formatStat(result.effect.value) });
  return [...rows, ...result.metrics.map((metric) => ({ label: metric.label, value: metric.value }))];
};

/** Build the single view model that both UI entry points render. */
export function buildAnalysisPresentation(result: AnalysisResult): AnalysisPresentation {
  const statistic = result.statistic;
  const level = `${formatStat(result.confidence * 100, 0)}%`;
  return {
    testID: `analysis-${result.kind}`,
    title: result.testName,
    summary: result.summary,
    decision: result.decision,
    statisticLabel: statistic?.label ?? null,
    statistic: statistic ? formatStat(statistic.statistic) : null,
    pValue: statistic ? formatPValue(statistic.pValue) : null,
    estimate: statistic?.estimate !== undefined ? formatStat(statistic.estimate) : null,
    interval: statistic?.ciLower !== undefined && statistic.ciUpper !== undefined
      ? `${level} interval ${formatStat(statistic.ciLower)} to ${formatStat(statistic.ciUpper)}`
      : null,
    effect: result.effect?.text ?? null,
    metrics: metricList(result),
    groups: result.groups.map((group) => ({
      name: group.name, n: String(group.n), mean: formatStat(group.mean), sd: formatStat(group.sd),
      interval: `${level} ${formatStat(group.ciLower)} to ${formatStat(group.ciUpper)}`,
      median: formatStat(group.median), range: `${formatStat(group.min)} to ${formatStat(group.max)}`,
    })),
    assumptions: result.assumptions,
    warnings: result.warnings,
    interpretation: result.interpretation,
    charts: result.charts,
  };
}
