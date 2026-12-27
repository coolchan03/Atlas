/** Shared analysis engine: descriptive stats, t-tests, correlation and ANOVA with plain-language results. */
import { studentTPValue, studentTQuantile } from './distributions';
import {
  finiteValues, leveneTest, meanOf, pearson, ranksOf, simpleFit, summarize, varianceOf,
  type LeveneResult, type SimpleFit,
} from './analysisMath';
import type {
  AnalysisEffect, AnalysisGroupInput, AnalysisOutcome, AnalysisStatistic, AnalysisChart,
  CorrelationMethod, GroupSummary, VarianceChoice,
} from './analysisTypes';
import { formatStat } from './interpret';
import {
  EPS, checkedConfidence, ciText, effectText, groupSummaryList, intervalChart, pText, pct, significantText,
} from './analysisCommon';

export { analyzeAnova } from './analysisAnova';

interface DescriptiveInput {
  groups: AnalysisGroupInput[];
  confidence?: number;
  valueName?: string;
}

/** Summarizes one or more groups; no hypothesis test or significance claim is made. */
export function analyzeDescriptive(input: DescriptiveInput): AnalysisOutcome {
  const checked = checkedConfidence(input.confidence);
  if (typeof checked === 'string') return { ok: false, error: checked };
  if (!input.groups.length) return { ok: false, error: 'Choose at least one numeric column to summarize.' };
  const groups = input.groups.map((group) => ({ name: group.name, values: finiteValues(group.values) }));
  if (groups.some((group) => group.values.length === 0)) return { ok: false, error: 'A selected column has no numeric values to summarize.' };
  const summaries = groupSummaryList({ groups, confidence: checked });
  const totalN = groups.reduce((sum, group) => sum + group.values.length, 0);
  const warnings: string[] = [];
  for (const group of summaries) {
    if (group.n < 2) warnings.push(`"${group.name}" has only ${group.n} value; a confidence interval needs at least two.`);
    else if (group.n < 10) warnings.push(`"${group.name}" has only ${group.n} values; check outliers before relying on the mean and standard deviation.`);
  }
  const charts: AnalysisChart[] = [];
  if (groups.length === 1) {
    const values = groups[0].values;
    charts.push({
      type: 'timeSeries', testID: 'analysis-describe-series', title: `Values of ${groups[0].name} in row order`,
      xLabel: 'Row', yLabel: groups[0].name,
      points: values.slice(0, 2000).map((value, index) => ({ x: index + 1, y: value })),
    });
  } else {
    charts.push(intervalChart({ testID: 'analysis-describe-interval', title: 'Group means with confidence intervals', xLabel: groups.map((g) => g.name).join(' / '), summaries }));
  }
  const interpretation = summaries.map((group) => `${group.name}: mean ${formatStat(group.mean)}, ${ciText(checked, group.ciLower, group.ciUpper)}; median ${formatStat(group.median)}; SD ${formatStat(group.sd)}; n ${group.n}.`);
  interpretation.push('Descriptive statistics describe these rows only. No hypothesis test was run, and no p-value is shown.');
  return {
    ok: true,
    result: {
      kind: 'descriptive', testName: 'Descriptive statistics',
      summary: `Summary of ${groups.length} column${groups.length === 1 ? '' : 's'} across ${totalN} value${totalN === 1 ? '' : 's'}.`,
      alpha: 1 - checked, confidence: checked, groups: summaries, metrics: [],
      statistic: null, effect: null,
      decision: 'No test was run. Read the center, spread and confidence intervals together.',
      assumptions: ['Descriptive statistics need no distribution assumption. Confidence intervals use the t distribution and assume independent observations.'],
      warnings, interpretation, charts,
    },
  };
}

interface TwoSampleInput {
  first: AnalysisGroupInput;
  second: AnalysisGroupInput;
  confidence?: number;
  variance?: VarianceChoice;
  valueName?: string;
  groupName?: string;
}

interface TwoSamplePlan { useWelch: boolean; method: string; reason: string; warn?: string }

function twoSamplePlan(input: { varianceMode: VarianceChoice; levene: LeveneResult; ratio: number }): TwoSamplePlan {
  const { varianceMode, levene, ratio } = input;
  const useWelch = varianceMode === 'welch' || (varianceMode === 'auto' && (levene.unequal || ratio > 1.5));
  const method = useWelch ? 'Welch t-test' : 'Student two-sample t-test';
  if (useWelch) {
    const why = varianceMode === 'auto'
      ? (levene.unequal ? ' because the Levene test found unequal variances' : ' because group sizes differ by more than 1.5 times')
      : ' by your choice';
    return { useWelch, method, reason: `Welch was used${why}.` };
  }
  const reason = `The pooled Student test was used${varianceMode === 'auto' ? ' because the Levene test did not find clear evidence of unequal variances and group sizes were similar' : ' by your choice'}.`;
  return {
    useWelch, method, reason,
    ...(varianceMode === 'classic' && levene.unequal ? { warn: 'The Levene test suggests unequal variances. Welch t-test is usually safer; the pooled test was forced by your choice.' } : {}),
  };
}

interface TwoSampleStats { t: number; df: number; se: number; pooledSd: number; difference: number }

function pooledStats(first: number[], second: number[]): TwoSampleStats {
  const n1 = first.length; const n2 = second.length;
  const m1 = meanOf(first); const m2 = meanOf(second);
  const v1 = varianceOf(first); const v2 = varianceOf(second);
  const pooledVar = ((n1 - 1) * v1 + (n2 - 1) * v2) / (n1 + n2 - 2);
  const se = Math.sqrt(Math.max(0, pooledVar * (1 / n1 + 1 / n2)));
  const difference = m1 - m2;
  return { t: se > EPS ? difference / se : (difference === 0 ? 0 : Infinity), df: n1 + n2 - 2, se, pooledSd: Math.sqrt(pooledVar), difference };
}

function welchStats(first: number[], second: number[]): TwoSampleStats {
  const n1 = first.length; const n2 = second.length;
  const m1 = meanOf(first); const m2 = meanOf(second);
  const v1 = varianceOf(first); const v2 = varianceOf(second);
  const a = v1 / n1; const b = v2 / n2;
  const se = Math.sqrt(Math.max(0, a + b));
  const df = a + b > EPS ? (a + b) ** 2 / (a * a / (n1 - 1) + b * b / (n2 - 1)) : n1 + n2 - 2;
  const pooledVar = ((n1 - 1) * v1 + (n2 - 1) * v2) / (n1 + n2 - 2);
  const difference = m1 - m2;
  return { t: se > EPS ? difference / se : (difference === 0 ? 0 : Infinity), df, se, pooledSd: Math.sqrt(pooledVar), difference };
}

/** Two independent groups: Student pooled t or Welch t, with Levene check, CI and Cohen's d. */
export function analyzeTwoSample(input: TwoSampleInput): AnalysisOutcome {
  const checked = checkedConfidence(input.confidence);
  if (typeof checked === 'string') return { ok: false, error: checked };
  const firstValues = finiteValues(input.first.values);
  const secondValues = finiteValues(input.second.values);
  if (firstValues.length < 2 || secondValues.length < 2) return { ok: false, error: 'Each group needs at least two numeric values for a two-sample t-test.' };
  const alpha = 1 - checked;
  const levene = leveneTest([firstValues, secondValues], alpha);
  const ratio = Math.max(firstValues.length, secondValues.length) / Math.min(firstValues.length, secondValues.length);
  const plan = twoSamplePlan({ varianceMode: input.variance ?? 'auto', levene, ratio });
  const { useWelch, method, reason: methodReason } = plan;
  const stats = useWelch ? welchStats(firstValues, secondValues) : pooledStats(firstValues, secondValues);
  const pValue = studentTPValue(stats.t, stats.df);
  const critical = studentTQuantile(1 - alpha / 2, stats.df);
  const half = Number.isFinite(critical) ? critical * stats.se : 0;
  const significant = pValue < alpha;
  const d = stats.pooledSd > EPS ? stats.difference / stats.pooledSd : (stats.difference === 0 ? 0 : Infinity);
  const summaries = groupSummaryList({ groups: [input.first, input.second], confidence: checked });
  const warnings: string[] = [];
  if (summaries.some((group) => group.n < 5)) warnings.push('One group has fewer than 5 values. The test assumes roughly normal data; check outliers and skew before trusting the p-value.');
  if (plan.warn) warnings.push(plan.warn);
  const statistic: AnalysisStatistic = {
    label: method, statistic: stats.t, df: stats.df, pValue, significant, estimate: stats.difference,
    ciLower: stats.difference - half, ciUpper: stats.difference + half,
  };
  const effect: AnalysisEffect = { label: "Cohen's d", value: d, text: `Cohen's d = ${formatStat(d)} (${effectText(d)} effect). Positive values mean ${input.first.name} is higher.` };
  const differenceInterval: GroupSummary = {
    name: 'Difference (first minus second)', n: firstValues.length + secondValues.length, mean: stats.difference, sd: stats.pooledSd,
    se: stats.se, min: 0, q1: 0, median: 0, q3: 0, max: 0, ciLower: statistic.ciLower ?? stats.difference, ciUpper: statistic.ciUpper ?? stats.difference,
  };
  const charts: AnalysisChart[] = [intervalChart({
    testID: 'analysis-two-sample-interval', title: 'Group means and difference with confidence intervals',
    xLabel: summaries.map((g) => g.name).join(' / '), summaries: [...summaries, differenceInterval],
  })];
  const interpretation = [
    `"${input.first.name}" has mean ${formatStat(summaries[0].mean)} (n = ${summaries[0].n}) and "${input.second.name}" has mean ${formatStat(summaries[1].mean)} (n = ${summaries[1].n}).`,
    `The estimated difference (${input.first.name} minus ${input.second.name}) is ${formatStat(stats.difference)}, ${ciText(checked, statistic.ciLower ?? 0, statistic.ciUpper ?? 0)}. ${method}: t(${formatStat(stats.df, 2)}) = ${formatStat(stats.t)}, ${pText(pValue)}.`,
    `At the ${pct(alpha)} level the difference is ${significantText(significant)}. ${methodReason}`,
  ];
  const summary = input.valueName && input.groupName
    ? `Comparing ${input.valueName} across ${input.groupName}: ${input.first.name} and ${input.second.name} (difference = first minus second).`
    : `Comparing ${input.valueName ? `${input.valueName} between ` : ''}${input.first.name} and ${input.second.name} (difference = first minus second).`;
  return {
    ok: true,
    result: {
      kind: 'two-sample', testName: method,
      summary,
      alpha, confidence: checked, groups: summaries,
      metrics: [
        { label: 'Mean difference', value: formatStat(stats.difference), numeric: stats.difference },
        { label: 'Levene p-value', value: formatStat(levene.pValue), numeric: levene.pValue },
        { label: 'Group size ratio', value: formatStat(ratio, 2), numeric: ratio },
      ],
      statistic, effect,
      decision: `The difference is ${significantText(significant)} at the ${pct(alpha)} level (${pText(pValue)}). A p-value is not the size of the effect; read the estimate, interval and Cohen's d.`,
      assumptions: [
        'Each row must be one independent observation in one group; the same item cannot appear in both groups.',
        `Levene test (median-centered): F(${levene.df1}, ${levene.df2}) = ${formatStat(levene.f)}, ${pText(levene.pValue)}. Variances look ${levene.unequal ? 'unequal' : 'similar'}.`,
        'The t-test assumes roughly normal data in each group, especially with small samples. Check outliers and skew.',
        'A confidence interval and p-value describe uncertainty from sampling; they do not prove that a group causes the difference.',
      ],
      warnings, interpretation, charts,
    },
  };
}

interface PairedInput {
  before: AnalysisGroupInput;
  after: AnalysisGroupInput;
  confidence?: number;
}

/** Paired t-test on row-aligned before/after values. Difference is after minus before. */
export function analyzePaired(input: PairedInput): AnalysisOutcome {
  const checked = checkedConfidence(input.confidence);
  if (typeof checked === 'string') return { ok: false, error: checked };
  if (input.before.values.length !== input.after.values.length) return { ok: false, error: 'Paired columns must have the same number of rows.' };
  const pairs = input.before.values.map((value, index) => ({ before: value, after: input.after.values[index] })).filter((pair) => Number.isFinite(pair.before) && Number.isFinite(pair.after));
  if (pairs.length < 2) return { ok: false, error: 'A paired t-test needs at least two complete pairs.' };
  const before = pairs.map((pair) => pair.before);
  const after = pairs.map((pair) => pair.after);
  const diffs = pairs.map((pair) => pair.after - pair.before);
  const n = pairs.length;
  const meanDiff = meanOf(diffs);
  const sdDiff = Math.sqrt(varianceOf(diffs));
  const se = sdDiff / Math.sqrt(n);
  const alpha = 1 - checked;
  const df = n - 1;
  const t = se > EPS ? meanDiff / se : (meanDiff === 0 ? 0 : Infinity);
  const pValue = studentTPValue(t, df);
  const critical = studentTQuantile(1 - alpha / 2, df);
  const half = Number.isFinite(critical) ? critical * se : 0;
  const significant = pValue < alpha;
  const dz = sdDiff > EPS ? meanDiff / sdDiff : (meanDiff === 0 ? 0 : Infinity);
  const summaries = summarize({ name: 'Before', values: before, confidence: checked });
  const afterSummary = summarize({ name: 'After', values: after, confidence: checked });
  const warnings: string[] = [];
  if (n < 5) warnings.push(`Only ${n} pairs are available. The paired t-test assumes roughly normal differences; check outliers before trusting the p-value.`);
  if (sdDiff <= EPS) warnings.push('All paired differences are the same, so the test has no spread to estimate uncertainty from.');
  const identity: Array<{ x: number; y: number }> = [];
  const minValue = Math.min(...before, ...after);
  const maxValue = Math.max(...before, ...after);
  identity.push({ x: minValue, y: minValue }, { x: maxValue, y: maxValue });
  const statistic: AnalysisStatistic = {
    label: 'Paired t-test', statistic: t, df, pValue, significant, estimate: meanDiff,
    ciLower: meanDiff - half, ciUpper: meanDiff + half,
  };
  const effect: AnalysisEffect = { label: "Cohen's d (paired)", value: dz, text: `Cohen's d for paired differences = ${formatStat(dz)} (${effectText(dz)} effect). Positive means the second value is higher.` };
  const charts: AnalysisChart[] = [
    {
      type: 'scatter', testID: 'analysis-paired-scatter', title: 'Before and after pairs', xLabel: input.before.name,
      yLabel: input.after.name, points: before.map((value, index) => ({ x: value, y: after[index] })),
      fitLine: identity, fitLabel: 'No change line (after = before)',
    },
    {
      type: 'residual', testID: 'analysis-paired-differences', title: 'Paired differences (after minus before)',
      xLabel: 'Pair', yLabel: 'Difference', points: diffs.map((value, index) => ({ x: index + 1, y: value })), referenceY: 0,
    },
  ];
  const interpretation = [
    `${n} complete pairs were compared. Before mean ${formatStat(summaries.mean)}, after mean ${formatStat(afterSummary.mean)}.`,
    `The mean difference (after minus before) is ${formatStat(meanDiff)}, ${ciText(checked, statistic.ciLower ?? 0, statistic.ciUpper ?? 0)}. Paired t(${df}) = ${formatStat(t)}, ${pText(pValue)}.`,
    `At the ${pct(alpha)} level the change is ${significantText(significant)}. A positive difference means the second value is higher.`,
  ];
  return {
    ok: true,
    result: {
      kind: 'paired', testName: 'Paired t-test',
      summary: `Paired comparison of ${input.before.name} and ${input.after.name} (${n} pairs).`,
      alpha, confidence: checked, groups: [summaries, afterSummary], metrics: [
        { label: 'Pairs used', value: String(n), numeric: n },
        { label: 'SD of differences', value: formatStat(sdDiff), numeric: sdDiff },
      ],
      statistic, effect,
      decision: `The mean change is ${significantText(significant)} at the ${pct(alpha)} level (${pText(pValue)}).`,
      assumptions: [
        'Each row must be one matched pair; the two values must refer to the same item, person or period.',
        'The paired t-test assumes the differences are roughly normal, especially with small samples. Check the difference chart for outliers.',
        'The order of rows must match: row i of the first column pairs only with row i of the second column.',
      ],
      warnings, interpretation, charts,
    },
  };
}

interface CorrelationInput {
  x: number[];
  y: number[];
  xName: string;
  yName: string;
  method?: CorrelationMethod;
  confidence?: number;
}

interface BandInput { fit: SimpleFit; minX: number; maxX: number; critical: number }

function confidenceBand(input: BandInput): Array<{ x: number; lower: number; upper: number }> {
  const { fit, minX, maxX, critical } = input;
  const steps = 20;
  const band: Array<{ x: number; lower: number; upper: number }> = [];
  for (let i = 0; i <= steps; i += 1) {
    const x = minX + ((maxX - minX) * i) / steps;
    const width = critical * fit.residualSd * Math.sqrt(1 / fit.n + (x - fit.xMean) ** 2 / fit.sxx);
    const center = fit.intercept + fit.slope * x;
    band.push({ x, lower: center - width, upper: center + width });
  }
  return band;
}

function correlationName(method: CorrelationMethod): { label: string; short: string; assumption: string } {
  if (method === 'pearson') {
    return {
      label: 'Pearson correlation', short: 'Pearson r',
      assumption: 'Pearson correlation measures a linear relationship; a curved relationship can have a low r even when the columns are strongly linked.',
    };
  }
  return {
    label: 'Spearman rank correlation', short: 'Spearman rho',
    assumption: 'Spearman correlation measures a monotonic relationship using ranks; it is less sensitive to outliers but does not measure linear slope.',
  };
}

interface CorrelationChartsInput {
  fit: SimpleFit | null; pairs: Array<{ x: number; y: number }>; xName: string; yName: string; method: CorrelationMethod; alpha: number; n: number;
}

function correlationCharts(input: CorrelationChartsInput): AnalysisChart[] {
  const { fit, pairs, xName, yName, method, alpha, n } = input;
  if (!fit) return [];
  const xs = pairs.map((pair) => pair.x);
  const minX = Math.min(...xs); const maxX = Math.max(...xs);
  const critical = studentTQuantile(1 - alpha / 2, n - 2);
  return [
    {
      type: 'scatter', testID: 'analysis-correlation-scatter', title: `${method === 'spearman' ? 'Rank' : 'Linear'} scatter with fit and confidence band`,
      xLabel: xName, yLabel: yName, points: pairs,
      fitLine: [{ x: minX, y: fit.intercept + fit.slope * minX }, { x: maxX, y: fit.intercept + fit.slope * maxX }],
      fitLabel: `Fit line: y = ${formatStat(fit.intercept)} + ${formatStat(fit.slope)} x`,
      band: confidenceBand({ fit, minX, maxX, critical }),
    },
    {
      type: 'residual', testID: 'analysis-correlation-residuals', title: 'Residuals from the linear fit',
      xLabel: 'Fitted value', yLabel: 'Residual', points: fit.fitted.map((value, index) => ({ x: value, y: fit.residuals[index] })), referenceY: 0,
    },
  ];
}

function fisherInterval(input: { r: number; n: number; alpha: number }): { ciLower?: number; ciUpper?: number } {
  if (input.n <= 3) return {};
  const half = studentTQuantile(1 - input.alpha / 2, input.n - 3) / Math.sqrt(input.n - 3);
  const fisher = Math.atanh(Math.max(-0.999999, Math.min(0.999999, input.r)));
  return { ciLower: Math.tanh(fisher - half), ciUpper: Math.tanh(fisher + half) };
}

function correlationWarnings(input: { n: number; method: CorrelationMethod }): string[] {
  const warnings: string[] = [];
  if (input.n < 10) warnings.push(`Only ${input.n} complete pairs are available. Correlation estimates are noisy on small samples.`);
  if (input.method === 'spearman' && input.n <= 3) warnings.push('The Spearman p-value uses a t approximation and needs more pairs for a stable estimate.');
  return warnings;
}

/** Pearson or Spearman correlation with a t-test, Fisher interval, scatter fit and CI band. */
export function analyzeCorrelation(input: CorrelationInput): AnalysisOutcome {
  const checked = checkedConfidence(input.confidence);
  if (typeof checked === 'string') return { ok: false, error: checked };
  if (input.x.length !== input.y.length) return { ok: false, error: 'Correlation columns must have the same number of rows.' };
  const pairs = input.x.map((value, index) => ({ x: value, y: input.y[index] })).filter((pair) => Number.isFinite(pair.x) && Number.isFinite(pair.y));
  const n = pairs.length;
  if (n < 3) return { ok: false, error: 'Correlation needs at least three complete pairs.' };
  const xs = pairs.map((pair) => pair.x);
  const ys = pairs.map((pair) => pair.y);
  const method = input.method ?? 'pearson';
  const r = method === 'spearman' ? pearson({ x: ranksOf(xs), y: ranksOf(ys) }) : pearson({ x: xs, y: ys });
  if (!Number.isFinite(r)) return { ok: false, error: 'Correlation is undefined because one column has no variation.' };
  const alpha = 1 - checked;
  const df = n - 2;
  const t = Math.abs(r) >= 1 ? Math.sign(r) * Infinity : r * Math.sqrt(df / (1 - r * r));
  const pValue = studentTPValue(t, df);
  const significant = pValue < alpha;
  const interval = fisherInterval({ r, n, alpha });
  const names = correlationName(method);
  const statistic: AnalysisStatistic = {
    label: names.short, statistic: r, df, pValue, significant, estimate: r, ...interval,
  };
  const effect: AnalysisEffect = { label: 'R squared', value: r * r, text: `${pct(r * r)} of the variation is shared linearly by the two columns (R squared = ${formatStat(r * r)}).` };
  const intervalText = interval.ciLower !== undefined && interval.ciUpper !== undefined
    ? `${ciText(checked, interval.ciLower, interval.ciUpper)} (${method === 'spearman' ? 'approximate ' : ''}Fisher z interval).`
    : 'A confidence interval needs at least four pairs.';
  return {
    ok: true,
    result: {
      kind: 'correlation', testName: names.label,
      summary: `Correlation of ${input.xName} with ${input.yName} across ${n} complete pairs.`,
      alpha, confidence: checked, groups: [], metrics: [
        { label: 'Pairs used', value: String(n), numeric: n },
        { label: 'Coefficient', value: formatStat(r), numeric: r },
      ],
      statistic, effect,
      decision: `The correlation is ${significantText(significant)} at the ${pct(alpha)} level (${pText(pValue)}). Read r and its interval for the direction and size.`,
      assumptions: [
        names.assumption,
        'Each pair must be independent of the other pairs. Repeated measures from one item need a different method.',
        'The p-value assumes roughly bivariate normal data for Pearson (or uses an approximation for Spearman). Check the scatter chart for outliers and groups.',
      ],
      warnings: correlationWarnings({ n, method }),
      interpretation: [
        `${names.label} between ${input.xName} and ${input.yName}: r = ${formatStat(r)}, n = ${n}, ${pText(pValue)}.`,
        intervalText,
        'The sign shows the direction (positive means both tend to rise together). Correlation does not prove that one column causes the other.',
      ],
      charts: correlationCharts({ fit: simpleFit({ x: xs, y: ys }), pairs, xName: input.xName, yName: input.yName, method, alpha, n }),
    },
  };
}

