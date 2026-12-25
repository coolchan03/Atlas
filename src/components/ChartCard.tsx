import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Polyline } from 'react-native-svg';
import { useTheme } from '../theme';
import { chartCaption, parseChart, shares, type ChartSeries, type ChartSpec } from '../study/chart';
import { HUE } from '../design/hues';
import { FONT_SIZE } from '../constants';


const PALETTE = [HUE.blue600, HUE.amber600, HUE.green600, HUE.red600, HUE.violet600, HUE.cyan600, HUE.pink600, HUE.lime600];
const st = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 10, padding: 12, marginVertical: 8 }, title: { fontWeight: '400', marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', marginTop: 6 }, dot: { width: 10, height: 10, borderRadius: 5, marginRight: 8 },
  barTrack: { flex: 1, height: 10, borderRadius: 5, marginHorizontal: 8 }, cap: { fontSize: FONT_SIZE.small, marginTop: 8 }, pie: { alignItems: 'center' },
  ends: { flexDirection: 'row', justifyContent: 'space-between' }, group: { marginTop: 8 }, barFill: { height: 10, borderRadius: 5 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 4 }, legendItem: { flexDirection: 'row', alignItems: 'center' },
});

const slice = (c: { cx: number; cy: number; r: number }, a0: number, a1: number) => {
  const { cx, cy, r } = c;
  const p = (a: number) => `${cx + r * Math.cos(a)} ${cy + r * Math.sin(a)}`;
  return `M ${cx} ${cy} L ${p(a0)} A ${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${p(a1)} Z`;
};

const seriesOf = (spec: ChartSpec): ChartSeries[] => spec.series ?? [{ name: spec.title, values: spec.values }];
const W = 300;
const H = 150;
const PAD = 8;

/** Lines over the labels, one per series, scaled between the lowest and highest value, with zero drawn when it is in range. */
const LineChart: React.FC<{ spec: ChartSpec; fmt: (v: number) => string }> = ({ spec, fmt }) => {
  const { colors } = useTheme();
  const all = seriesOf(spec);
  const nums = all.flatMap((s) => s.values);
  const lo = Math.min(...nums, 0);
  // Small values (0.2 to 0.4) keep their own scale; only a flat line gets a range of 1, so it is drawn at all.
  const top = Math.max(...nums, lo);
  const hi = top > lo ? top : lo + 1;
  const x = (i: number) => PAD + (i * (W - 2 * PAD)) / Math.max(1, spec.labels.length - 1);
  const y = (v: number) => H - PAD - ((v - lo) / (hi - lo)) * (H - 2 * PAD);
  return (
    <View testID="chart-line">
      <Text style={[st.cap, { color: colors.textMuted }]}>{fmt(hi)}</Text>
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
        {lo < 0 && <Line x1={PAD} x2={W - PAD} y1={y(0)} y2={y(0)} stroke={colors.border} strokeWidth={1} />}
        {all.map((s, k) => (
          <React.Fragment key={s.name || k}>
            <Polyline points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} fill="none" stroke={PALETTE[k % PALETTE.length]} strokeWidth={2} />
            {s.values.map((v, i) => <Circle key={i} cx={x(i)} cy={y(v)} r={2.5} fill={PALETTE[k % PALETTE.length]} />)}
          </React.Fragment>
        ))}
      </Svg>
      <Text style={[st.cap, { color: colors.textMuted }]}>{fmt(lo)}</Text>
      <View style={st.ends}>
        <Text style={{ color: colors.textSecondary }}>{spec.labels[0]}</Text>
        <Text style={{ color: colors.textSecondary }}>{spec.labels[spec.labels.length - 1]}</Text>
      </View>
    </View>
  );
};

/** The names of the series, by colour, when there is more than one. */
const Legend: React.FC<{ spec: ChartSpec }> = ({ spec }) => {
  const { colors } = useTheme();
  if (!spec.series || spec.series.length < 2) return null;
  return (
    <View style={st.legend} testID="chart-legend">
      {spec.series.map((s, k) => (
        <View key={s.name || k} style={st.legendItem}>
          <View style={[st.dot, { backgroundColor: PALETTE[k % PALETTE.length] }]} />
          <Text style={{ color: colors.textSecondary }}>{s.name}</Text>
        </View>
      ))}
    </View>
  );
};

/** @public Reached by name through require() (tests, other modules): the export is used. */
export const ChartCard: React.FC<{ spec: ChartSpec }> = ({ spec }) => {
  const { colors } = useTheme();
  const pct = shares(spec.type === 'pie' ? spec.values : spec.values.map(() => 1));
  const all = seriesOf(spec);
  const max = Math.max(...all.flatMap((s) => s.values).map(Math.abs), 1);
  let angle = -Math.PI / 2; const total = spec.values.reduce((s, v) => s + v, 0);
  const fmt = (v: number) => `${Number.isInteger(v) ? v : Number(v.toFixed(2))}${spec.unit ? ' '.concat(String(spec.unit)) : ''}`;
  const many = all.length > 1;
  return (
    <View testID="chart-card" style={[st.card, { borderColor: colors.border }]}>
      {!!spec.title && <Text style={[st.title, { color: colors.text }]}>{spec.title}</Text>}
      <Legend spec={spec} />
      {spec.type === 'pie' && <View style={st.pie}><Svg width={160} height={160}>{spec.values.map((v, i) => {
        const a1 = angle + (v / total) * Math.PI * 2; const d = slice({ cx: 80, cy: 80, r: 76 }, angle, Math.min(a1, angle + Math.PI * 2 - 0.0001)); angle = a1;
        return v > 0 ? <Path key={i} d={d} fill={PALETTE[i % PALETTE.length]} /> : null;
      })}</Svg></View>}
      {spec.type === 'line' && <LineChart spec={spec} fmt={fmt} />}
      {spec.labels.map((l, i) => (
        <View key={i} style={many && spec.type === 'bar' ? st.group : st.row}>
          {!many && <View style={[st.dot, { backgroundColor: PALETTE[i % PALETTE.length] }]} />}
          <Text style={{ color: colors.text }}>{l}</Text>
          {spec.type === 'bar' && !many && <View style={[st.barTrack, { backgroundColor: colors.surfaceLight }]}><View style={[{ width: `${Math.max(2, (Math.abs(spec.values[i]) / max) * 100)}%` }, st.barFill, { backgroundColor: PALETTE[i % PALETTE.length] }]} /></View>}
          {spec.type === 'bar' && many && all.map((s, k) => (
            <View key={k} style={st.row}>
              <View style={[st.barTrack, { backgroundColor: colors.surfaceLight }]}><View style={[{ width: `${Math.max(2, (Math.abs(s.values[i]) / max) * 100)}%` }, st.barFill, { backgroundColor: PALETTE[k % PALETTE.length] }]} /></View>
              <Text style={{ color: colors.textSecondary }}>{fmt(s.values[i])}</Text>
            </View>
          ))}
          {spec.type === 'pie' && <Text style={{ color: colors.textSecondary }}>{`  ${pct[i]}% (${fmt(spec.values[i])})`}</Text>}
          {spec.type === 'bar' && !many && <Text style={{ color: colors.textSecondary }}>{fmt(spec.values[i])}</Text>}
          {spec.type === 'line' && <Text style={{ color: colors.textSecondary }}>{`  ${all.map((s) => fmt(s.values[i])).join(', ')}`}</Text>}
        </View>
      ))}
      <Text style={[st.cap, { color: spec.source ? colors.textMuted : colors.error }]}>{chartCaption(spec)}</Text>
    </View>
  );
};

/** Renders a ```chart block, or says why it could not be drawn. */
export const ChartBlock: React.FC<{ content: string }> = ({ content }) => {
  const { colors } = useTheme();
  const r = parseChart(content);
  return r.chart ? <ChartCard spec={r.chart} /> : <Text style={{ color: colors.error }}>{r.error}</Text>;
};
