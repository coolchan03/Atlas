/** Upright forms: side-by-side columns, stacked columns and the bins of a histogram. */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Line, Rect } from 'react-native-svg';
import { useTheme } from '../../theme';
import { Label, seriesOf, shared, useSeriesColors, type Draw } from './common';

const W = 300;
const H = 150;
/** The most labels that each fit under their own column. */
const FITS = 8;

/** Text under or over the columns: one for each when they fit, else the first and the last. */
const Along: React.FC<{ items: string[] }> = ({ items }) => {
  const { colors } = useTheme();
  if (items.length > FITS) {
    return <View style={shared.between}><Label tone="textMuted" text={items[0]} /><Label tone="textMuted" text={items[items.length - 1]} /></View>;
  }
  return (
    <View style={styles.along}>
      {items.map((item, i) => <Text key={i} numberOfLines={2} style={[shared.meta, styles.each, { color: colors.textSecondary }]}>{item}</Text>)}
    </View>
  );
};

interface Block { key: string; x: number; width: number; from: number; to: number; color: string }

const Plot: React.FC<{ blocks: Block[]; low: number; high: number }> = ({ blocks, low, high }) => {
  const { colors } = useTheme();
  const y = (v: number) => H - ((v - low) / (high - low || 1)) * H;
  return (
    <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
      {blocks.map((b) => (
        <Rect key={b.key} x={b.x} width={b.width} y={y(Math.max(b.from, b.to))} height={Math.max(1, Math.abs(y(b.from) - y(b.to)))} rx={2} fill={b.color} />
      ))}
      <Line x1={0} x2={W} y1={y(0)} y2={y(0)} stroke={colors.border} strokeWidth={1} />
    </Svg>
  );
};

/** `gap` is the space between neighbouring labels' columns, as a share of the slot each label has. */
const Grouped: React.FC<Parameters<Draw>[0] & { gap: number; testID: string }> = ({ spec, fmt, gap, testID }) => {
  const hues = useSeriesColors();
  const all = seriesOf(spec);
  const nums = all.flatMap((s) => s.values);
  const slot = W / spec.labels.length;
  const width = Math.max(1, (slot * (1 - gap)) / all.length - (all.length > 1 ? 2 : 0));
  const blocks = spec.labels.flatMap((_, i) => all.map((s, k) => ({
    key: `${i}-${k}`, x: i * slot + (slot * gap) / 2 + k * (width + 2), width, from: 0, to: s.values[i], color: hues[k % hues.length],
  })));
  return (
    <View testID={testID}>
      {all.length === 1 && spec.labels.length <= FITS && <Along items={spec.values.map(fmt)} />}
      <Plot blocks={blocks} low={Math.min(0, ...nums)} high={Math.max(0, ...nums)} />
      <Along items={spec.labels} />
      {all.length > 1 && spec.labels.map((label, i) => <Label key={i} tone="textSecondary" text={`${label}: ${all.map((s) => fmt(s.values[i])).join(', ')}`} />)}
    </View>
  );
};

export const Columns: Draw = (props) => <Grouped {...props} gap={0.3} testID="chart-column" />;
export const Histogram: Draw = (props) => <Grouped {...props} gap={0.04} testID="chart-histogram" />;

export const Stacked: Draw = ({ spec, fmt }) => {
  const hues = useSeriesColors();
  const all = seriesOf(spec);
  const totals = spec.labels.map((_, i) => all.reduce((sum, s) => sum + s.values[i], 0));
  const slot = W / spec.labels.length;
  const blocks = spec.labels.flatMap((_, i) => {
    let base = 0;
    return all.map((s, k) => {
      const from = base;
      base += s.values[i];
      return { key: `${i}-${k}`, x: i * slot + slot * 0.15, width: slot * 0.7, from, to: base, color: hues[k % hues.length] };
    });
  });
  return (
    <View testID="chart-stacked">
      <Plot blocks={blocks} low={0} high={Math.max(...totals, 1e-9)} />
      <Along items={spec.labels} />
      {spec.labels.map((label, i) => <Label key={i} tone="textSecondary" text={`${label}: ${fmt(totals[i])} (${all.map((s) => fmt(s.values[i])).join(' + ')})`} />)}
    </View>
  );
};

const styles = StyleSheet.create({
  along: { flexDirection: 'row' },
  each: { flex: 1, textAlign: 'center' },
});
