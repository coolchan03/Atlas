/** Shared presentation view for analysis results. Both Statistics and Hypothesis Lab render this component. */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import type { AnalysisPresentation } from '../statistics/presentation';
import { AnalysisChartView } from './AnalysisChart';
import { ExplainResults } from './ExplainResults';

interface Props {
  presentation: AnalysisPresentation;
  testIDPrefix?: string;
}

const ListCard: React.FC<{ title: string; lines: string[]; testID: string; tone?: 'warning' }> = ({ title, lines, testID, tone }) => {
  const { colors } = useTheme();
  if (!lines.length) return null;
  const color = tone === 'warning' ? colors.error : colors.text;
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={testID}>
      <Text style={[styles.sectionTitle, { color: colors.text }]}>{title}</Text>
      {lines.map((line, index) => (
        <Text key={`${index}-${line.slice(0, 16)}`} style={[styles.body, { color }]} testID={`${testID}-${index}`}>{line}</Text>
      ))}
    </View>
  );
};

/** The report as text, for the model to explain. */
const asText = (p: AnalysisPresentation): string => [
  p.summary, p.decision, p.pValue ? `p value ${p.pValue}` : '', p.interval, p.effect,
  ...p.metrics.map((m) => `${m.label}: ${m.value}`),
  ...p.groups.map((g) => `${g.name}: n ${g.n}, mean ${g.mean}, standard deviation ${g.sd}, median ${g.median}`),
  ...p.interpretation, ...p.assumptions, ...p.warnings,
].filter(Boolean).join('\n');

/** Render a shared analysis presentation model with charts and plain-language notes. */
export const AnalysisReport: React.FC<Props> = ({ presentation, testIDPrefix = 'stats' }) => {
  const { colors } = useTheme();
  const prefix = testIDPrefix;
  return (
    <View style={styles.root} testID={`${prefix}-analysis-report`}>
      <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
        <Text style={[styles.title, { color: colors.text }]} testID={`${prefix}-analysis-title`}>{presentation.title}</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]} testID={`${prefix}-analysis-summary`}>{presentation.summary}</Text>
        <View style={styles.metrics}>
          {presentation.metrics.map((metric, index) => (
            <View key={`${metric.label}-${index}`} style={styles.metric}>
              <Text style={[styles.metricLabel, { color: colors.textMuted }]}>{metric.label}</Text>
              <Text style={[styles.metricValue, { color: colors.text }]} testID={`${prefix}-analysis-metric-${index}`}>{metric.value}</Text>
            </View>
          ))}
        </View>
        <Text style={[styles.decision, { color: colors.text }]} testID={`${prefix}-analysis-decision`}>{presentation.decision}</Text>
      </View>

      {presentation.groups.length > 0 && (
        <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`${prefix}-analysis-groups`}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Group summaries</Text>
          {presentation.groups.map((group, index) => (
            <View key={`${group.name}-${index}`} style={[styles.groupRow, { borderTopColor: colors.border }]} testID={`${prefix}-analysis-group-${index}`}>
              <Text style={[styles.body, { color: colors.text }]}>{group.name}</Text>
              <Text style={[styles.small, { color: colors.textSecondary }]}>
                {`n ${group.n} · mean ${group.mean} · SD ${group.sd} · median ${group.median} · range ${group.range} · ${group.interval}`}
              </Text>
            </View>
          ))}
        </View>
      )}

      {!!presentation.charts.length && (
        <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`${prefix}-analysis-charts`}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Charts</Text>
          {presentation.charts.map((chart) => (
            <View key={chart.testID} style={styles.chartBlock} testID={`${prefix}-${chart.testID}`}>
              <AnalysisChartView chart={chart} />
            </View>
          ))}
        </View>
      )}

      <ListCard title="Assumptions and checks" lines={presentation.assumptions} testID={`${prefix}-analysis-assumptions`} />
      <ListCard title="Warnings" lines={presentation.warnings} testID={`${prefix}-analysis-warnings`} tone="warning" />
      <ListCard title="What this means" lines={presentation.interpretation} testID={`${prefix}-analysis-interpretation`} />
      <ExplainResults key={presentation.summary} title={presentation.title} results={() => asText(presentation)} />
    </View>
  );
};

const styles = StyleSheet.create({
  root: { gap: SPACING.md },
  card: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h2 },
  sectionTitle: { ...TYPOGRAPHY.h3 },
  body: { ...TYPOGRAPHY.body },
  small: { ...TYPOGRAPHY.bodySmall },
  decision: { ...TYPOGRAPHY.body },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.md },
  metric: { minWidth: 120, flexGrow: 1 },
  metricLabel: { ...TYPOGRAPHY.label },
  metricValue: { ...TYPOGRAPHY.h2 },
  groupRow: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: SPACING.sm, gap: 2 },
  chartBlock: { gap: SPACING.sm },
});
