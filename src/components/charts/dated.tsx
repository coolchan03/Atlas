/** Dated forms: a timeline of events and a schedule of tasks. */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../../theme';
import { SPACING } from '../../constants';
import { Dot, Label, Track, shared, useSeriesColors, type Draw } from './common';

export const Timeline: Draw = ({ spec }) => {
  const { colors } = useTheme();
  const hues = useSeriesColors();
  return (
    <View testID="chart-timeline">
      {spec.labels.map((date, i) => (
        <View key={i} style={styles.event}>
          <View style={styles.rail}>
            <Dot color={hues[0]} />
            {i < spec.labels.length - 1 && <View style={[styles.line, { backgroundColor: colors.border }]} />}
          </View>
          <View style={styles.what}>
            <Label tone="textMuted" text={date} />
            <Label text={spec.notes?.[i]} />
          </View>
        </View>
      ))}
    </View>
  );
};

const day = (n: number) => new Date(n * 86400000).toISOString().slice(0, 10);

export const Gantt: Draw = ({ spec }) => {
  const hues = useSeriesColors();
  const spans = spec.spans ?? [];
  const first = Math.min(...spans.map((s) => s[0]));
  const last = Math.max(...spans.map((s) => s[1]));
  const length = last - first + 1;
  return (
    <View testID="chart-gantt">
      {spec.labels.map((task, i) => (
        <View key={i} style={shared.group}>
          <View style={shared.between}>
            <Label text={task} />
            <Label tone="textSecondary" text={`${day(spans[i][0])} to ${day(spans[i][1])}`} />
          </View>
          <Track color={hues[0]} from={(spans[i][0] - first) / length} width={spec.values[i] / length} />
        </View>
      ))}
      <Label tone="textMuted" text={`${day(first)} to ${day(last)}, ${length} days`} />
    </View>
  );
};

const styles = StyleSheet.create({
  event: { flexDirection: 'row', gap: SPACING.sm },
  rail: { alignItems: 'center', paddingTop: SPACING.xs },
  line: { width: 1, flex: 1, marginTop: SPACING.xs },
  what: { flex: 1, paddingBottom: SPACING.md },
});
