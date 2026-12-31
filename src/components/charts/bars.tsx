/** Horizontal forms: compared bars, a funnel of stages and a waterfall of changes. */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../../theme';
import { SPACING } from '../../constants';
import { Dot, Label, Track, seriesOf, shared, useSeriesColors, type Draw } from './common';

export const Bars: Draw = ({ spec, fmt }) => {
  const hues = useSeriesColors();
  const all = seriesOf(spec);
  const max = Math.max(...all.flatMap((s) => s.values).map(Math.abs), 1e-9);
  const many = all.length > 1;
  return (
    <View testID="chart-bar">
      {spec.labels.map((label, i) => (
        <View key={i} style={many ? shared.group : shared.row}>
          <Label text={label} />
          {many ? all.map((s, k) => (
            <View key={k} style={shared.row}>
              <Track color={hues[k % hues.length]} width={Math.abs(s.values[i]) / max} />
              <Label tone="textSecondary" text={fmt(s.values[i])} />
            </View>
          )) : (
            <>
              <Track color={hues[0]} width={Math.abs(spec.values[i]) / max} />
              <Label tone="textSecondary" text={fmt(spec.values[i])} />
            </>
          )}
        </View>
      ))}
    </View>
  );
};

/** Each stage against the first, centred so the narrowing shows. */
export const Funnel: Draw = ({ spec, fmt }) => {
  const hues = useSeriesColors();
  const first = spec.values[0];
  const widest = Math.max(...spec.values);
  return (
    <View testID="chart-funnel">
      {spec.labels.map((label, i) => (
        <View key={i} style={shared.group}>
          <View style={shared.between}>
            <Label text={label} />
            <Label tone="textSecondary" text={`${fmt(spec.values[i])} (${Math.round((spec.values[i] / first) * 100)}% of ${spec.labels[0]})`} />
          </View>
          <View style={shared.center}>
            <View style={[shared.fill, { width: `${Math.max(2, (spec.values[i] / widest) * 100)}%`, backgroundColor: hues[0] }]} />
          </View>
        </View>
      ))}
    </View>
  );
};

/** Each change starts where the last one ended. A rise and a fall differ by colour and by their sign. */
export const Waterfall: Draw = ({ spec, fmt }) => {
  const hues = useSeriesColors();
  const { colors } = useTheme();
  const ends = spec.values.reduce<number[]>((out, v) => [...out, (out[out.length - 1] ?? 0) + v], []);
  const low = Math.min(0, ...ends);
  const span = Math.max(0, ...ends) - low || 1;
  const bar = (a: number, b: number) => ({ from: (Math.min(a, b) - low) / span, width: Math.abs(b - a) / span });
  const total = ends[ends.length - 1];
  return (
    <View testID="chart-waterfall">
      {spec.labels.map((label, i) => (
        <View key={i} style={shared.group}>
          <View style={shared.between}>
            <Label text={label} />
            <Label tone="textSecondary" text={`${spec.values[i] > 0 ? '+' : ''}${fmt(spec.values[i])}`} />
          </View>
          <View style={styles.line}>
            <Dot color={hues[spec.values[i] < 0 ? 1 : 0]} />
            <Track color={hues[spec.values[i] < 0 ? 1 : 0]} {...bar(ends[i] - spec.values[i], ends[i])} />
          </View>
        </View>
      ))}
      <View style={shared.group}>
        <View style={shared.between}>
          <Label text="Total" />
          <Label tone="textSecondary" text={fmt(total)} />
        </View>
        <Track color={colors.textMuted} {...bar(0, total)} />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({ line: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs } });
