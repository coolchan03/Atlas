import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { FONT_SIZE } from '../constants';
import {
  buildPerformanceReport, getPerformanceSamples, loadPerformanceSamples, metricDefinition, subscribePerformanceSamples,
  type PerformanceSample,
} from '../services/performance';

const formatValue = (rate: boolean, unit: string, value: number): string =>
  rate ? `${(value * 100).toFixed(1)}%` : `${value} ${unit}`;

/** Settings card with the per-device and model performance dashboard (audit N21). */
export function PerformanceDashboardCard() {
  const { colors } = useTheme();
  const [samples, setSamples] = useState<PerformanceSample[]>(getPerformanceSamples);
  useEffect(() => {
    let active = true;
    const refresh = (): void => { if (active) setSamples(getPerformanceSamples()); };
    const unsubscribe = subscribePerformanceSamples(refresh);
    loadPerformanceSamples().then(refresh, refresh);
    return () => { active = false; unsubscribe(); };
  }, []);
  const report = useMemo(() => buildPerformanceReport({ samples }), [samples]);
  return (
    <View style={[st.card, { backgroundColor: colors.surface }]}>
      <Text style={[st.h, { color: colors.text }]}>Device performance</Text>
      <Text style={[st.p, { color: colors.textSecondary }]}>
        Only measured traces are shown. Each number keeps the device, model, backend, build, OS and dataset that produced it.
      </Text>
      {samples.length === 0 && (
        <Text style={[st.p, { color: colors.textMuted }]}>
          No measured traces yet. The budgets are proposed targets, not device measurements.
        </Text>
      )}
      {report.deviceModels.map((row) => (
        <View key={row.key} style={[st.group, { borderColor: colors.border }]}>
          <Text style={[st.name, { color: colors.text }]}>{row.device} / {row.model}</Text>
          <Text style={[st.meta, { color: colors.textSecondary }]}>
            {row.backend} · build {row.build} · {row.osVersion} · {row.samples} sample(s)
          </Text>
          <Text style={[st.meta, { color: colors.textMuted }]}>
            Datasets: {row.datasets.length ? row.datasets.join(', ') : 'not stated'} · {row.firstAt} to {row.lastAt}
          </Text>
          {row.metrics.map((item) => (
            <Text key={item.metric} style={[st.metric, { color: colors.text }]}>
              {metricDefinition(item.metric).label}: median {formatValue(metricDefinition(item.metric).rate, metricDefinition(item.metric).unit, item.stats.median)}
            </Text>
          ))}
          {row.missingMetrics.length > 0 && (
            <Text style={[st.meta, { color: colors.textMuted }]}>Not recorded yet: {row.missingMetrics.join(', ')}</Text>
          )}
        </View>
      ))}
      {samples.length > 0 && (
        <Text style={[st.meta, { color: colors.textSecondary }]}>
          Provenance: {report.provenance.measuredSamples} measured, {report.provenance.importedSamples} imported.
          Models: {report.provenance.models.join(', ') || 'not stated'}.
        </Text>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  card: { borderRadius: 10, padding: 14, marginBottom: 14 },
  h: { fontSize: FONT_SIZE.bodyLarge, fontWeight: '400' },
  p: { fontSize: FONT_SIZE.compact, lineHeight: 18, marginTop: 4 },
  group: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, padding: 10, marginTop: 10 },
  name: { fontSize: FONT_SIZE.compact, fontWeight: '400' },
  meta: { fontSize: FONT_SIZE.small, marginTop: 2 },
  metric: { fontSize: FONT_SIZE.small, marginTop: 2 },
});
