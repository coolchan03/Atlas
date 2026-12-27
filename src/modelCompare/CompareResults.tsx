/**
 * Side-by-side view of a manual comparison: one column per model for verdict, speed, memory and errors,
 * then each fixture with both answers and their check results.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { describeMemory, formatDuration, formatSpeed } from './metrics';
import { DEVICE_ONLY_NOTE } from './verdict';
import type { CheckStatus, ComparisonReport, FixtureResult, ModelCompareSummary } from './types';

const ANSWER_LIMIT = 420;

function clip(text: string): string {
  const clean = text.trim();
  if (!clean) return '(no text)';
  return clean.length > ANSWER_LIMIT ? `${clean.slice(0, ANSWER_LIMIT)}...` : clean;
}

function verdictColor(level: string, colors: ReturnType<typeof useTheme>['colors']): string {
  if (level === 'compatible') return colors.success;
  if (level === 'incompatible') return colors.error;
  if (level === 'tight') return colors.primary;
  return colors.textSecondary;
}

function verdictIcon(level: string): string {
  if (level === 'compatible') return 'check-circle';
  if (level === 'incompatible') return 'x-circle';
  if (level === 'cancelled') return 'slash';
  if (level === 'tight') return 'alert-circle';
  return 'help-circle';
}

function checkColor(status: CheckStatus, colors: ReturnType<typeof useTheme>['colors']): string {
  if (status === 'pass') return colors.success;
  if (status === 'fail' || status === 'error') return colors.error;
  return colors.textSecondary;
}

function checkLabel(status: CheckStatus): string {
  if (status === 'pass') return 'PASS';
  if (status === 'fail') return 'FAIL';
  if (status === 'error') return 'ERROR';
  return 'MANUAL';
}

function checkLine(result: FixtureResult): string {
  return result.check.reason ? `${checkLabel(result.check.status)} · ${result.check.reason}` : checkLabel(result.check.status);
}

function errorLine(result: FixtureResult): string {
  return result.errorCode ? `${result.errorCode}: ${result.error ?? ''}` : String(result.error ?? '');
}

const Metric: React.FC<{ label: string; value: string; colors: ReturnType<typeof useTheme>['colors'] }> = ({ label, value, colors }) => (
  <View style={styles.metric}>
    <Text style={[styles.metricLabel, { color: colors.textMuted }]}>{label}</Text>
    <Text style={[styles.metricValue, { color: colors.text }]}>{value}</Text>
  </View>
);

const ModelColumn: React.FC<{ summary: ModelCompareSummary; index: 0 | 1 }> = ({ summary, index }) => {
  const { colors } = useTheme();
  const tint = verdictColor(summary.verdict.level, colors);
  return (
    <View style={[styles.column, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`compare-model-${index}`}>
      <Text style={[styles.modelName, { color: colors.text }]} numberOfLines={3}>{summary.model.name}</Text>
      <Text style={[styles.meta, { color: colors.textMuted }]} numberOfLines={2}>{`${summary.model.quantization} · ${summary.model.engine}`}</Text>
      <View style={[styles.verdict, { borderColor: tint }]} testID={`compare-verdict-${index}`}>
        <Icon name={verdictIcon(summary.verdict.level)} size={16} color={tint} />
        <Text style={[styles.verdictText, { color: tint }]}>{summary.verdict.label}</Text>
      </View>
      {summary.verdict.reasons.map((reason) => (
        <Text key={reason} style={[styles.reason, { color: colors.textSecondary }]}>{reason}</Text>
      ))}
      <Metric label="Load time" value={summary.loadMs == null ? 'not measured' : formatDuration(summary.loadMs)} colors={colors} />
      <Metric label="Speed" value={summary.results.length ? formatSpeed(summary.averageTokensPerSecond, summary.speedEstimated) : 'not measured'} colors={colors} />
      <Metric label="Memory" value={describeMemory(summary)} colors={colors} />
      <Metric label="Backend" value={summary.backend ?? 'not reported'} colors={colors} />
      <Metric label="Checks" value={`${summary.passed} pass, ${summary.failed} fail, ${summary.manual} manual, ${summary.errors} error`} colors={colors} />
      {!!summary.error && (
        <Text style={[styles.error, { color: colors.error }]} testID={`compare-model-error-${index}`}>{summary.error}</Text>
      )}
    </View>
  );
};

const ResultCell: React.FC<{ result?: FixtureResult; modelIndex: 0 | 1; fixtureId: string }> = ({ result, modelIndex, fixtureId }) => {
  const { colors } = useTheme();
  if (!result) {
    return (
      <View style={styles.cell} testID={`compare-result-${modelIndex}-${fixtureId}`}>
        <Text style={[styles.meta, { color: colors.textMuted }]}>Not run for this model.</Text>
      </View>
    );
  }
  return (
    <View style={styles.cell} testID={`compare-result-${modelIndex}-${fixtureId}`}>
      <Text style={[styles.check, { color: checkColor(result.check.status, colors) }]} testID={`compare-check-${modelIndex}-${fixtureId}`}>
        {checkLine(result)}
      </Text>
      <Text style={[styles.answer, { color: colors.text }]}>{clip(result.text)}</Text>
      <Text style={[styles.meta, { color: colors.textMuted }]}>
        {`${formatDuration(result.wallMs)} · ${formatSpeed(result.tokensPerSecond, result.speedEstimated)}`}
      </Text>
      {!!result.error && <Text style={[styles.error, { color: colors.error }]}>{errorLine(result)}</Text>}
    </View>
  );
};

/** Both model columns plus the same fixture's answers next to each other. */
export const CompareResults: React.FC<{ report: ComparisonReport }> = ({ report }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.wrap} testID="compare-results">
      {report.cancelled && (
        <Text style={[styles.note, { color: colors.primary }]} testID="compare-cancelled">Stopped before all prompts finished. These are partial results only.</Text>
      )}
      <View style={styles.row}>
        <ModelColumn summary={report.models[0]} index={0} />
        <ModelColumn summary={report.models[1]} index={1} />
      </View>
      <Text style={[styles.heading, { color: colors.text }]}>Answers side by side</Text>
      {report.fixtures.map((fixture) => (
        <View key={fixture.id} style={[styles.fixtureCard, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`compare-fixture-result-${fixture.id}`}>
          <Text style={[styles.fixtureTitle, { color: colors.text }]}>{fixture.title}</Text>
          <Text style={[styles.prompt, { color: colors.textMuted }]}>{fixture.prompt}</Text>
          <View style={styles.row}>
            <ResultCell result={report.models[0].results.find((r) => r.fixtureId === fixture.id)} modelIndex={0} fixtureId={fixture.id} />
            <ResultCell result={report.models[1].results.find((r) => r.fixtureId === fixture.id)} modelIndex={1} fixtureId={fixture.id} />
          </View>
        </View>
      ))}
      <Text style={[styles.note, { color: colors.textMuted }]} testID="compare-device-note">{DEVICE_ONLY_NOTE}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: SPACING.md },
  row: { flexDirection: 'row', gap: SPACING.sm, alignItems: 'stretch' },
  column: { flex: 1, minWidth: 0, borderWidth: 1, borderRadius: 12, padding: SPACING.sm, gap: SPACING.xs },
  modelName: { ...TYPOGRAPHY.body, fontWeight: '400' },
  meta: { ...TYPOGRAPHY.bodySmall },
  verdict: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.xs, paddingVertical: 4 },
  verdictText: { ...TYPOGRAPHY.bodySmall, fontWeight: '400', flex: 1 },
  reason: { ...TYPOGRAPHY.bodySmall },
  metric: { gap: 1 },
  metricLabel: { ...TYPOGRAPHY.label, fontWeight: '400' },
  metricValue: { ...TYPOGRAPHY.bodySmall },
  error: { ...TYPOGRAPHY.bodySmall },
  heading: { ...TYPOGRAPHY.h3, fontWeight: '400' },
  fixtureCard: { borderWidth: 1, borderRadius: 12, padding: SPACING.sm, gap: SPACING.xs },
  fixtureTitle: { ...TYPOGRAPHY.body, fontWeight: '400' },
  prompt: { ...TYPOGRAPHY.bodySmall },
  cell: { flex: 1, minWidth: 0, gap: 3, paddingTop: SPACING.xs },
  check: { ...TYPOGRAPHY.bodySmall, fontWeight: '400' },
  answer: { ...TYPOGRAPHY.bodySmall },
  note: { ...TYPOGRAPHY.bodySmall },
});
