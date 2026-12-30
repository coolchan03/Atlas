import React, { useState } from 'react';
import { Clipboard, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { chartCaption, parseChart, type ChartSpec, type ChartType } from '../study/chart';
import { CHART_NAMES, canSort, chartRows, chartViews, sortedBySize } from '../study/chartViews';
import { askAbout, canAskHere, chartForAsk } from '../phone/askAbout';
import { safeFileName, saveText } from '../study/exportFiles';
import { tableToCsv } from '../utils/tableFormat';
import { DRAWINGS } from './charts';
import { Dot, shared, useSeriesColors } from './charts/common';

/** Forms that colour each series, so need the key above them when there is more than one. */
const KEYED: ChartType[] = ['bar', 'column', 'stacked', 'line', 'area', 'radar'];

/** The names of the series, by colour, when there is more than one. */
const Legend: React.FC<{ spec: ChartSpec }> = ({ spec }) => {
  const { colors } = useTheme();
  const hues = useSeriesColors();
  if (!spec.series || spec.series.length < 2 || !KEYED.includes(spec.type)) return null;
  return (
    <View style={st.legend} testID="chart-legend">
      {spec.series.map((s, k) => (
        <View key={s.name || k} style={st.legendItem}>
          <Dot color={hues[k % hues.length]} />
          <Text style={[shared.text, { color: colors.textSecondary }]}>{s.name}</Text>
        </View>
      ))}
    </View>
  );
};

const Action: React.FC<{ label: string; testID: string; on?: boolean; onPress: () => void }> = ({ label, testID, on, onPress }) => {
  const { colors } = useTheme();
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!on }} testID={testID} onPress={onPress} hitSlop={st.slop}>
      <Text style={[st.action, { color: on ? colors.primary : colors.textMuted }]}>{label}</Text>
    </TouchableOpacity>
  );
};

/** The numbers behind the drawing, for reading exact values. */
const Numbers: React.FC<{ rows: string[][] }> = ({ rows }) => {
  const { colors } = useTheme();
  return (
    <ScrollView horizontal testID="chart-table">
      <View>
        {rows.map((row, r) => (
          <View key={r} style={[st.tableRow, { borderBottomColor: colors.border }]}>
            {row.map((cell, c) => <Text key={c} style={[st.cell, { color: r ? colors.text : colors.textMuted }]}>{cell}</Text>)}
          </View>
        ))}
      </View>
    </ScrollView>
  );
};

/** @public Reached by name through require() (tests, other modules): the export is used. */
export const ChartCard: React.FC<{ spec: ChartSpec }> = ({ spec }) => {
  const { colors } = useTheme();
  const [chosen, setChosen] = useState<ChartType | null>(null);
  const [sorted, setSorted] = useState(false);
  const [numbers, setNumbers] = useState(false);
  const [done, setDone] = useState('');
  const views = chartViews(spec);
  const type = chosen && views.includes(chosen) ? chosen : spec.type;
  const base: ChartSpec = { ...spec, type };
  const shown = sorted && canSort(base) ? sortedBySize(base) : base;
  const Drawing = DRAWINGS[type];
  const fmt = (v: number) => `${Number.isInteger(v) ? v : Number(v.toFixed(2))}${spec.unit ? ' '.concat(spec.unit) : ''}`;
  const rows = chartRows(shown);
  const save = async () => { if (await saveText(safeFileName(spec.title || 'chart', 'csv'), tableToCsv(rows))) setDone('save'); };
  return (
    <View testID="chart-card" style={[st.card, { borderColor: colors.border }]}>
      {!!spec.title && <Text style={[st.title, { color: colors.text }]}>{spec.title}</Text>}
      {views.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.actions}>
          {views.map((v) => <Action key={v} label={CHART_NAMES[v]} testID={`chart-view-${v}`} on={v === type} onPress={() => setChosen(v)} />)}
        </ScrollView>
      )}
      <Legend spec={shown} />
      <Drawing spec={shown} fmt={fmt} />
      {numbers && <Numbers rows={rows} />}
      <View style={st.actions}>
        {canSort(base) && <Action label="Largest first" testID="chart-sort" on={sorted} onPress={() => setSorted(!sorted)} />}
        <Action label="Numbers" testID="chart-numbers" on={numbers} onPress={() => setNumbers(!numbers)} />
        <Action label={done === 'copy' ? 'Copied' : 'Copy'} testID="chart-copy" onPress={() => { Clipboard.setString(rows.map((r) => r.join('\t')).join('\n')); setDone('copy'); }} />
        <Action label={done === 'save' ? 'Saved' : 'Save CSV'} testID="chart-save" onPress={() => { save().catch(() => setDone('')); }} />
        {canAskHere() && <Action label="Ask about this" testID="chart-ask" onPress={() => askAbout(chartForAsk(shown))} />}
      </View>
      <Text style={[st.caption, { color: spec.source ? colors.textMuted : colors.error }]}>{chartCaption(spec)}</Text>
    </View>
  );
};

/** Renders a ```chart block, or says why it could not be drawn. */
export const ChartBlock: React.FC<{ content: string }> = ({ content }) => {
  const { colors } = useTheme();
  const r = parseChart(content);
  return r.chart ? <ChartCard spec={r.chart} /> : <Text style={[shared.text, { color: colors.error }]}>{r.error}</Text>;
};

const st = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, marginVertical: SPACING.sm, gap: SPACING.xs },
  title: { ...TYPOGRAPHY.body },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.lg, paddingVertical: SPACING.xs },
  action: { ...TYPOGRAPHY.meta },
  slop: { top: 10, bottom: 10, left: 8, right: 8 },
  caption: { ...TYPOGRAPHY.meta },
  tableRow: { flexDirection: 'row', borderBottomWidth: 1 },
  cell: { ...TYPOGRAPHY.meta, width: 96, paddingVertical: SPACING.xs, paddingRight: SPACING.sm },
});
