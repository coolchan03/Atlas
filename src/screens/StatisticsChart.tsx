/** A small scatter chart drawn with plain views so it works everywhere without an extra chart library. */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { formatStat } from '../statistics/interpret';
import type { ChartPoint } from '../statistics/types';

interface Props {
  title: string;
  testID: string;
  points: ChartPoint[];
  highlight?: boolean[];
  xLabel: string;
  yLabel: string;
}

export const StatisticsChart: React.FC<Props> = ({ title, testID, points, highlight = [], xLabel, yLabel }) => {
  const { colors } = useTheme();
  const stride = Math.ceil(points.length / 160);
  const shown = points.length > 160 ? points.filter((_, index) => index % stride === 0) : points;
  const shownHighlight = points.length > 160 ? highlight.filter((_, index) => index % stride === 0) : highlight;
  const xs = shown.map((point) => point.x);
  const ys = shown.map((point) => point.y);
  let minX = Math.min(...xs, 0);
  let maxX = Math.max(...xs, 0);
  let minY = Math.min(...ys, 0);
  let maxY = Math.max(...ys, 0);
  if (!shown.length) { minX = 0; maxX = 1; minY = 0; maxY = 1; }
  if (maxX - minX < 1e-12) { minX -= 1; maxX += 1; }
  if (maxY - minY < 1e-12) { minY -= 1; maxY += 1; }
  const leftFor = (x: number) => 4 + 92 * ((x - minX) / (maxX - minX));
  const topFor = (y: number) => 94 - 88 * ((y - minY) / (maxY - minY));
  return (
    <View testID={testID} accessible accessibilityLabel={`${title}. ${points.length} points. ${xLabel} from ${formatStat(minX)} to ${formatStat(maxX)}. ${yLabel} from ${formatStat(minY)} to ${formatStat(maxY)}.`}>
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      <View style={[styles.plot, { borderColor: colors.border, backgroundColor: colors.surface }]}>
        {shown.map((point, index) => (
          <View key={`${index}-${point.x}-${point.y}`} testID={`${testID}-point-${index}`}
            style={[styles.dot, { left: `${leftFor(point.x)}%`, top: `${topFor(point.y)}%`, backgroundColor: shownHighlight[index] ? colors.error : colors.primary }]} />
        ))}
      </View>
      <View style={styles.captionRow}>
        <Text style={[styles.caption, { color: colors.textMuted }]}>{xLabel}: {formatStat(minX)} to {formatStat(maxX)}</Text>
        <Text style={[styles.caption, { color: colors.textMuted }]}>{yLabel}: {formatStat(minY)} to {formatStat(maxY)}</Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  title: { ...TYPOGRAPHY.bodySmall, marginBottom: SPACING.xs },
  plot: { height: 150, borderWidth: 1, borderRadius: 8, position: 'relative' },
  dot: { position: 'absolute', width: 8, height: 8, borderRadius: 4, marginLeft: -4, marginTop: -4 },
  captionRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: SPACING.xs, marginTop: SPACING.xs },
  caption: { ...TYPOGRAPHY.meta },
});
