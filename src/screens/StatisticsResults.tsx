/** Results for a regression run: summary, coefficients, charts, diagnostics and export buttons. */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button } from '../components/Button';
import { formatStat } from '../statistics/interpret';
import type { RegressionResult } from '../statistics/types';
import type { AnalysisChart } from '../statistics/analysisTypes';
import { AnalysisChartView } from '../components/AnalysisChart';
import { ExplainResults } from '../components/ExplainResults';

interface Props {
  result: RegressionResult;
  exportNote: string;
  exporting: 'csv' | 'xlsx' | null;
  onExportCsv: () => void;
  onExportXlsx: () => void;
}

const Metric: React.FC<{ label: string; value: string; testID?: string }> = ({ label, value, testID }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.metric}>
      <Text style={[styles.metricLabel, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[styles.metricValue, { color: colors.text }]} testID={testID}>{value}</Text>
    </View>
  );
};

const ResultSection: React.FC<{ title: string; children: React.ReactNode; testID?: string }> = ({ title, children, testID }) => {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={testID}>
      <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>{title}</Text>
      {children}
    </View>
  );
};

const CI = '%';
const r2Suffix = (value: number | null): string => (value === null ? '' : `, R squared ${formatStat(value)}`);
const holdoutText = (result: RegressionResult): string => {
  if (!result.holdout) return '';
  const h = result.holdout;
  const split = h.mode === 'random' ? `a fixed-seed random ${h.testN} rows (seed ${h.seed ?? 42})` : `the last ${h.testN} rows`;
  return `Holdout (fit on ${h.trainN} rows, tested on ${split}): RMSE ${formatStat(h.rmse)}, MAE ${formatStat(h.mae)}${r2Suffix(h.rSquared)}.`;
};
const cvText = (result: RegressionResult): string => {
  if (!result.crossValidation) return '';
  const cv = result.crossValidation;
  const order = cv.mode === 'random' ? ` (fixed-seed random order, seed ${cv.seed ?? 42})` : '';
  return `${cv.folds}-fold cross-validation${order}: RMSE ${formatStat(cv.rmse)}, MAE ${formatStat(cv.mae)}${r2Suffix(cv.rSquared)}.`;
};
const pLabel = (value: number | null): string => {
  if (value === null || !Number.isFinite(value)) return 'p not available';
  return value < 0.001 ? 'p < 0.001' : `p = ${formatStat(value, 3)}`;
};

/** The fit as text, for the model to explain. */
const regressionText = (result: RegressionResult): string => [
  `Target ${result.target}, predictors ${result.predictors.join(', ')}, ${result.n} rows.`,
  `R squared ${formatStat(result.rSquared)}, adjusted ${formatStat(result.adjustedRSquared)}, typical miss (RMSE) ${formatStat(result.rmse)}.`,
  ...result.coefficients.map((t) => {
    if (t.aliased) return `${t.name}: not estimable`;
    const lower = t.ciLower === null ? 'n/a' : formatStat(t.ciLower);
    const upper = t.ciUpper === null ? 'n/a' : formatStat(t.ciUpper);
    return `${t.name}: estimate ${formatStat(t.estimate)}, interval ${lower} to ${upper}, ${pLabel(t.pValue)}`;
  }),
  holdoutText(result), cvText(result), ...result.interpretation, ...result.warnings,
].filter(Boolean).join('\n');

/** The full regression report shown under the input form. */
export const StatisticsResults: React.FC<Props> = ({ result, exportNote, exporting, onExportCsv, onExportXlsx }) => {
  const { colors } = useTheme();
  const confidence = `${formatStat(result.confidence * 100, 1)}${CI}`;
  const flagged = result.rows.filter((row) => row.outlier || row.highLeverage);
  const highlight = result.rows.map((row) => row.outlier || row.highLeverage);
  const actualPoints = result.charts.actualVsFitted.map((point, index) => ({ ...point, label: `Row ${result.rows[index]?.sourceIndex ?? index + 1}` }));
  const residualPoints = result.charts.residualsVsFitted.map((point, index) => ({ ...point, label: `Row ${result.rows[index]?.sourceIndex ?? index + 1}` }));
  const coefficientIntervals = result.coefficients
    .filter((term) => !term.aliased && term.ciLower !== null && term.ciUpper !== null)
    .map((term) => ({ label: term.name, estimate: term.estimate, lower: term.ciLower as number, upper: term.ciUpper as number }));
  const charts: AnalysisChart[] = [
    { type: 'scatter', testID: 'stats-chart-actual', title: 'Observed and fitted values', xLabel: 'Fitted', yLabel: 'Observed', points: actualPoints, highlight },
    { type: 'scatter', testID: 'stats-chart-residuals', title: 'Residuals by fitted value', xLabel: 'Fitted', yLabel: 'Residual', points: residualPoints, referenceY: 0, highlight },
    { type: 'timeSeries', testID: 'stats-chart-residual-order', title: 'Residuals in row order', xLabel: 'Row', yLabel: 'Residual', points: result.charts.residualsVsIndex, referenceY: 0 },
    ...(coefficientIntervals.length ? [{ type: 'interval' as const, testID: 'stats-chart-coefficients', title: `Coefficient estimates with ${confidence} intervals`, xLabel: 'Estimate', intervals: coefficientIntervals, referenceX: 0 }] : []),
  ];
  return (
    <View testID="stats-result" style={styles.root}>
      <ResultSection title="Model summary" testID="stats-summary">
        <Text style={[styles.body, { color: colors.textSecondary }]} testID="stats-summary-text">
          {`${result.target} explained by ${result.predictors.join(', ')} using ${result.n} row${result.n === 1 ? '' : 's'}.`}
        </Text>
        <View style={styles.metrics}>
          <Metric label="R squared" value={formatStat(result.rSquared)} testID="stats-r2" />
          <Metric label="Adjusted R squared" value={formatStat(result.adjustedRSquared)} testID="stats-adj-r2" />
          <Metric label="Residual standard error" value={formatStat(result.residualStandardError)} testID="stats-rse" />
          <Metric label="Rows used" value={String(result.n)} testID="stats-n" />
          <Metric label="Terms estimated" value={String(result.rank)} testID="stats-rank" />
          <Metric label="Error type" value={result.errorType === 'classical' ? 'Classical OLS' : 'HC3 robust'} testID="stats-error-type" />
        </View>
        <Text style={[styles.body, { color: colors.textSecondary }]} testID="stats-fit-extra">
          {`RMSE ${formatStat(result.rmse)} · MAE ${formatStat(result.mae)} · ${result.dfResidual} residual degrees of freedom`}
        </Text>
      </ResultSection>

      {result.warnings.length > 0 && (
        <ResultSection title="Warnings" testID="stats-warnings">
          {result.warnings.map((warning, index) => (
            <Text key={`${index}-${warning.slice(0, 12)}`} style={[styles.warning, { color: colors.error }]} testID={`stats-warning-${index}`}>
              {warning}
            </Text>
          ))}
        </ResultSection>
      )}

      <ResultSection title="What this means" testID="stats-interpretation">
        {result.interpretation.map((line, index) => (
          <Text key={`${index}-${line.slice(0, 12)}`} style={[styles.body, { color: colors.text }]} testID={`stats-interpretation-${index}`}>
            {line}
          </Text>
        ))}
      </ResultSection>

      <ResultSection title="Coefficients" testID="stats-coefficients">
        <Text style={[styles.body, { color: colors.textMuted }]}>
          {`Intervals use the ${confidence} confidence level. ${result.errorType === 'classical' ? 'Classical standard errors.' : 'HC3 heteroskedasticity-robust standard errors.'}`}
        </Text>
        {result.coefficients.map((term, index) => (
          <View key={term.name} style={[styles.term, { borderTopColor: colors.border }]} testID={`stats-coef-${index}`}>
            <Text style={[styles.termName, { color: colors.text }]}>{term.name}</Text>
            {term.aliased ? (
              <Text style={[styles.bodySmall, { color: colors.error }]}>Left out: constant or collinear with other terms.</Text>
            ) : (
              <>
                <Text style={[styles.body, { color: colors.text }]}>
                  {`Estimate ${formatStat(term.estimate)} · SE ${term.stdError === null ? 'not available' : formatStat(term.stdError)}`}
                </Text>
                <Text style={[styles.bodySmall, { color: colors.textSecondary }]}>
                  {`${confidence} CI ${term.ciLower === null ? 'not available' : formatStat(term.ciLower)} to ${term.ciUpper === null ? 'not available' : formatStat(term.ciUpper)} · ${pLabel(term.pValue)}`}
                </Text>
              </>
            )}
          </View>
        ))}
      </ResultSection>

      {(result.holdout || result.crossValidation) && (
        <ResultSection title="Out-of-sample checks" testID="stats-checks">
          {result.holdout && (
            <Text style={[styles.body, { color: colors.text }]} testID="stats-holdout">
              {holdoutText(result)}
            </Text>
          )}
          {result.crossValidation && (
            <Text style={[styles.body, { color: colors.text }]} testID="stats-cv">
              {cvText(result)}
            </Text>
          )}
        </ResultSection>
      )}

      <ResultSection title="Charts" testID="stats-charts">
        {charts.map((chart) => (
          <View key={chart.testID} style={styles.chartBlock}>
            <AnalysisChartView chart={chart} />
          </View>
        ))}
        <Text style={[styles.bodySmall, { color: colors.textMuted }]}>Each point is one row. Red points are flagged for a large residual or high influence. Tap a chart or use its arrow buttons to read a point or interval.</Text>
      </ResultSection>

      <ResultSection title="Rows to check" testID="stats-influential">
        {flagged.length === 0 ? (
          <Text style={[styles.body, { color: colors.textSecondary }]} testID="stats-no-influential">
            No rows were flagged for a large residual or high influence.
          </Text>
        ) : flagged.slice(0, 8).map((row, index) => (
          <Text key={row.sourceIndex} style={[styles.body, { color: colors.text }]} testID={`stats-influential-${index}`}>
            {`Row ${row.sourceIndex}: residual ${formatStat(row.residual)}, leverage ${formatStat(row.leverage, 3)}, Cook's distance ${formatStat(row.cooksDistance, 3)}${row.outlier ? ', large residual or influence' : ''}${row.highLeverage ? ', high leverage' : ''}.`}
          </Text>
        ))}
        {flagged.length > 8 && <Text style={[styles.bodySmall, { color: colors.textMuted }]}>{`${flagged.length - 8} more flagged rows are in the exported data.`}</Text>}
      </ResultSection>

      <ResultSection title="Export" testID="stats-export">
        <View style={styles.exportRow}>
          <Button title={exporting === 'csv' ? 'Saving' : 'Export CSV'} variant="outline" size="small" disabled={exporting !== null}
            icon={<Icon name="download" size={16} color={colors.textSecondary} />} onPress={onExportCsv} testID="stats-export-csv" />
          <Button title={exporting === 'xlsx' ? 'Saving' : 'Export Excel'} variant="outline" size="small" disabled={exporting !== null}
            icon={<Icon name="grid" size={16} color={colors.textSecondary} />} onPress={onExportXlsx} testID="stats-export-xlsx" />
        </View>
        <Text style={[styles.bodySmall, { color: colors.textMuted }]}>The CSV and Excel files hold the summary, coefficients, predictions and chart data. Nothing is uploaded.</Text>
        {!!exportNote && <Text accessibilityLiveRegion="polite" style={[styles.body, { color: colors.textSecondary }]} testID="stats-export-note">{exportNote}</Text>}
      </ResultSection>
      <ExplainResults title={`Regression of ${result.target}`} results={() => regressionText(result)} />
    </View>
  );
};

const styles = StyleSheet.create({
  root: { gap: SPACING.md },
  card: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, gap: SPACING.sm },
  sectionTitle: { ...TYPOGRAPHY.h3 },
  body: { ...TYPOGRAPHY.body },
  bodySmall: { ...TYPOGRAPHY.bodySmall },
  warning: { ...TYPOGRAPHY.bodySmall },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.md },
  metric: { minWidth: 130, flexGrow: 1 },
  metricLabel: { ...TYPOGRAPHY.label },
  metricValue: { ...TYPOGRAPHY.h2 },
  term: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: SPACING.sm, gap: 2 },
  termName: { ...TYPOGRAPHY.body },
  exportRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  chartBlock: { gap: SPACING.sm },
});
