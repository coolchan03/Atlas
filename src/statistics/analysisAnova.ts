/** One-way ANOVA with Levene check, eta squared and optional Welch ANOVA. */
import { fUpperTail } from './distributions';
import {
  finiteValues, leveneTest, meanOf, oneWaySums, varianceOf,
  type LeveneResult, type OneWaySums,
} from './analysisMath';
import type {
  AnalysisEffect, AnalysisGroupInput, AnalysisOutcome, AnalysisStatistic, VarianceChoice,
} from './analysisTypes';
import { formatStat } from './interpret';
import {
  EPS, checkedConfidence, groupSummaryList, intervalChart, pct, pText,
} from './analysisCommon';

interface AnovaInput {
  groups: AnalysisGroupInput[];
  confidence?: number;
  variance?: VarianceChoice;
  valueName?: string;
}

interface WelchAnova { f: number; df1: number; df2: number; pValue: number; available: boolean }

function welchAnova(cleaned: number[][]): WelchAnova {
  const k = cleaned.length;
  const nTotal = cleaned.reduce((sum, values) => sum + values.length, 0);
  const variances = cleaned.map(varianceOf);
  if (variances.some((value) => value <= EPS)) return { f: 0, df1: k - 1, df2: nTotal - k, pValue: 1, available: false };
  const weights = cleaned.map((values, index) => values.length / variances[index]);
  const sumW = weights.reduce((a, b) => a + b, 0);
  const means = cleaned.map(meanOf);
  const weightedMean = means.reduce((sum, value, index) => sum + weights[index] * value, 0) / sumW;
  const numerator = means.reduce((sum, value, index) => sum + weights[index] * (value - weightedMean) ** 2, 0) / (k - 1);
  const lambda = weights.reduce((sum, weight, index) => sum + (1 - weight / sumW) ** 2 / (cleaned[index].length - 1), 0);
  const denominator = 1 + (2 * (k - 2) / (k * k - 1)) * lambda;
  const f = numerator / denominator;
  const df2 = (k * k - 1) / (3 * lambda);
  return { f, df1: k - 1, df2, pValue: fUpperTail(f, k - 1, df2), available: true };
}

interface AnovaChoiceInput { varianceMode: VarianceChoice; classic: OneWaySums; welch: WelchAnova; levene: LeveneResult }
interface AnovaChoice { useWelch: boolean; method: string; df2: number; f: number; pValue: number; warnings: string[] }

function chooseAnova(input: AnovaChoiceInput): AnovaChoice {
  const { varianceMode, classic, welch, levene } = input;
  const useWelch = welch.available && (varianceMode === 'welch' || (varianceMode === 'auto' && levene.unequal));
  const warnings: string[] = [];
  if (varianceMode === 'classic' && levene.unequal) warnings.push('The Levene test suggests unequal variances. Welch ANOVA is usually safer; the classic ANOVA was forced by your choice.');
  if (varianceMode === 'welch' && !welch.available) warnings.push('Welch ANOVA needs variation in every group. The classic ANOVA is shown instead.');
  return {
    useWelch, method: useWelch ? 'Welch one-way ANOVA' : 'One-way ANOVA',
    df2: useWelch ? welch.df2 : classic.df2, f: useWelch ? welch.f : classic.f, pValue: useWelch ? welch.pValue : classic.pValue, warnings,
  };
}

interface AnovaNarrativeInput {
  groupsCount: number; n: number; alpha: number; classic: OneWaySums; welch: WelchAnova; levene: LeveneResult;
  choice: AnovaChoice; significant: boolean; eta2: number; valueName?: string;
}

function anovaMetrics(input: { classic: OneWaySums; welch: WelchAnova; levene: LeveneResult; eta2: number }) {
  const { classic, welch, levene, eta2 } = input;
  const rows = [
    { label: 'Classic F', value: formatStat(classic.f), numeric: classic.f },
    { label: 'Classic p-value', value: formatStat(classic.pValue), numeric: classic.pValue },
    { label: 'Levene p-value', value: formatStat(levene.pValue), numeric: levene.pValue },
  ];
  if (welch.available) rows.push({ label: 'Welch F', value: formatStat(welch.f), numeric: welch.f }, { label: 'Eta squared', value: formatStat(eta2), numeric: eta2 });
  return rows;
}

function anovaNarrative(input: AnovaNarrativeInput): { summary: string; decision: string; assumptions: string[]; interpretation: string[] } {
  const { groupsCount, n, alpha, classic, levene, choice, significant, eta2, valueName } = input;
  const differs = significant ? 'statistically different' : 'not statistically distinguishable';
  const varianceLine = levene.unequal
    ? ` The Levene test found unequal variances (${pText(levene.pValue)}).`
    : ` The Levene test did not find clear evidence of unequal variances (${pText(levene.pValue)}).`;
  return {
    summary: `One-way comparison of ${valueName ?? 'values'} across ${groupsCount} groups (${n} values).`,
    decision: `The group means are ${differs} at the ${pct(alpha)} level (${pText(choice.pValue)}). Effect size eta squared is ${formatStat(eta2)}.`,
    assumptions: [
      'Each row must be one independent observation in one group.',
      'ANOVA assumes roughly normal data within each group, especially for small groups. Check outliers.',
      `Levene test (median-centered): F(${levene.df1}, ${levene.df2}) = ${formatStat(levene.f)}, ${pText(levene.pValue)}. Variances look ${levene.unequal ? 'unequal' : 'similar'}.`,
      choice.useWelch ? 'Welch ANOVA does not assume equal variances; it adjusts the degrees of freedom.' : 'Classic ANOVA assumes equal variances across groups. Use Welch ANOVA when variances differ.',
    ],
    interpretation: [
      `The test compares the mean across ${groupsCount} groups (${n} values in total).`,
      `${choice.method}: F(${formatStat(classic.df1, 0)}, ${formatStat(choice.df2, 2)}) = ${formatStat(choice.f)}, ${pText(choice.pValue)}, eta squared = ${formatStat(eta2)}.`,
      `At the ${pct(alpha)} level the group means are ${differs}.${varianceLine}`,
      'ANOVA tells you that at least one group differs; it does not say which pairs differ. Compare the intervals and group means, and use a planned comparison for a specific pair.',
    ],
  };
}

/** One-way ANOVA across two or more groups, with Levene check, eta squared and optional Welch ANOVA. */
export function analyzeAnova(input: AnovaInput): AnalysisOutcome {
  const checked = checkedConfidence(input.confidence);
  if (typeof checked === 'string') return { ok: false, error: checked };
  if (input.groups.length < 2) return { ok: false, error: 'Choose a group column with at least two groups.' };
  const groups = input.groups.map((group) => ({ name: group.name, values: finiteValues(group.values) }));
  if (groups.some((group) => group.values.length < 2)) return { ok: false, error: 'Each group needs at least two numeric values for ANOVA.' };
  const alpha = 1 - checked;
  const cleaned = groups.map((group) => group.values);
  const classic = oneWaySums(cleaned);
  const levene = leveneTest(cleaned, alpha);
  const welch = welchAnova(cleaned);
  const choice = chooseAnova({ varianceMode: input.variance ?? 'auto', classic, welch, levene });
  const significant = choice.pValue < alpha;
  const totalSS = classic.ssBetween + classic.ssWithin;
  const eta2 = totalSS > EPS ? classic.ssBetween / totalSS : 0;
  const msWithin = classic.df2 > 0 ? classic.ssWithin / classic.df2 : 0;
  const omega2 = Math.max(0, totalSS > EPS ? (classic.ssBetween - classic.df1 * msWithin) / (totalSS + msWithin) : 0);
  const summaries = groupSummaryList({ groups, confidence: checked });
  const warnings = [...choice.warnings];
  for (const group of summaries) if (group.n < 5) warnings.push(`Group "${group.name}" has only ${group.n} values; small groups make the normality assumption and variance estimate less reliable.`);
  const statistic: AnalysisStatistic = { label: choice.method, statistic: choice.f, df: [classic.df1, choice.df2], pValue: choice.pValue, significant };
  const effect: AnalysisEffect = { label: 'Eta squared', value: eta2, text: `Eta squared = ${formatStat(eta2)}: about ${pct(eta2)} of the total variation is between groups. Omega squared = ${formatStat(omega2)}.` };
  const narrative = anovaNarrative({
    groupsCount: groups.length, n: classic.n, alpha, classic, welch, levene, choice, significant, eta2, valueName: input.valueName,
  });
  return {
    ok: true,
    result: {
      kind: 'anova', testName: choice.method,
      summary: narrative.summary,
      alpha, confidence: checked, groups: summaries,
      metrics: anovaMetrics({ classic, welch, levene, eta2 }),
      statistic, effect, decision: narrative.decision,
      assumptions: narrative.assumptions, warnings,
      interpretation: narrative.interpretation,
      charts: [intervalChart({
        testID: 'analysis-anova-interval', title: 'Group means with confidence intervals', xLabel: groups.map((group) => group.name).join(' / '), summaries,
      })],
    },
  };
}
