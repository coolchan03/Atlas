/** Rows by columns (heatmap), the spread of groups (box plot) and a few headline figures (stats). */
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Line, Rect } from 'react-native-svg';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { quantile } from '../../study/chartParse';
import { Label, seriesOf, shared, useSeriesColors, type Draw } from './common';

/** One colour, stronger for larger numbers; the number is written in every cell. */
export const Heatmap: Draw = ({ spec, fmt }) => {
  const { colors } = useTheme();
  const hues = useSeriesColors();
  const all = seriesOf(spec);
  const nums = all.flatMap((s) => s.values);
  const low = Math.min(...nums);
  const span = Math.max(...nums) - low || 1;
  return (
    <ScrollView horizontal testID="chart-heatmap">
      <View>
        <View style={styles.cells}>
          <Text style={[styles.head, shared.meta, { color: colors.textMuted }]} />
          {spec.labels.map((l, i) => <Text key={i} numberOfLines={2} style={[styles.cell, shared.meta, { color: colors.textMuted }]}>{l}</Text>)}
        </View>
        {all.map((s, k) => (
          <View key={s.name || k} style={styles.cells}>
            <Text numberOfLines={2} style={[styles.head, shared.meta, { color: colors.textSecondary }]}>{s.name}</Text>
            {s.values.map((v, i) => (
              <View key={i} style={styles.box}>
                <View style={[styles.tint, { backgroundColor: hues[0], opacity: 0.08 + 0.45 * ((v - low) / span) }]} />
                <Text style={[styles.value, { color: colors.text }]}>{fmt(v)}</Text>
              </View>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  );
};

const W = 300;

export const BoxPlot: Draw = ({ spec, fmt }) => {
  const { colors } = useTheme();
  const hues = useSeriesColors();
  const groups = spec.samples ?? [];
  const low = Math.min(...groups.map((g) => g[0]));
  const span = Math.max(...groups.map((g) => g[g.length - 1])) - low || 1;
  const x = (v: number) => 4 + ((v - low) / span) * (W - 8);
  return (
    <View testID="chart-box">
      {groups.map((g, i) => {
        const [q1, middle, q3] = [0.25, 0.5, 0.75].map((q) => quantile(g, q));
        return (
          <View key={i} style={shared.group}>
            <Label text={spec.labels[i]} />
            <Svg width="100%" height={28} viewBox={`0 0 ${W} 28`} preserveAspectRatio="none">
              <Line x1={x(g[0])} x2={x(g[g.length - 1])} y1={14} y2={14} stroke={colors.textMuted} strokeWidth={1} />
              <Rect x={x(q1)} width={Math.max(2, x(q3) - x(q1))} y={4} height={20} rx={3} fill={hues[0]} fillOpacity={0.3} stroke={hues[0]} strokeWidth={1} />
              <Line x1={x(middle)} x2={x(middle)} y1={4} y2={24} stroke={hues[0]} strokeWidth={3} />
            </Svg>
            <Label tone="textSecondary" text={`Lowest ${fmt(g[0])}, middle ${fmt(middle)}, highest ${fmt(g[g.length - 1])}`} />
          </View>
        );
      })}
    </View>
  );
};

export const Stats: Draw = ({ spec, fmt }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.tiles} testID="chart-stats">
      {spec.labels.map((label, i) => (
        <View key={i} style={[styles.tile, { borderColor: colors.border }]}>
          <Label tone="textMuted" text={label} />
          <Text style={[styles.figure, { color: colors.text }]}>{fmt(spec.values[i])}</Text>
          {!!spec.notes?.[i] && <Label tone="textSecondary" text={spec.notes[i]} />}
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  cells: { flexDirection: 'row', alignItems: 'stretch' },
  head: { width: 72, paddingRight: SPACING.xs, alignSelf: 'center' },
  cell: { width: 56, textAlign: 'center' },
  box: { width: 54, margin: 1, paddingVertical: SPACING.sm, alignItems: 'center', justifyContent: 'center' },
  tint: { ...StyleSheet.absoluteFillObject, borderRadius: 4 },
  value: { ...TYPOGRAPHY.meta },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  tile: { flexGrow: 1, flexBasis: 120, borderWidth: 1, borderRadius: 8, padding: SPACING.md },
  figure: { ...TYPOGRAPHY.h1 },
});
