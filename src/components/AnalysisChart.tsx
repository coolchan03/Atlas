/** Interactive chart for shared analysis results: scatter with fit/band, time series, residuals and intervals. */
import React, { useMemo, useState } from 'react';
import {
  Pressable, StyleSheet, Text, TouchableOpacity, View,
  type GestureResponderEvent, type LayoutChangeEvent,
} from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { formatStat } from '../statistics/interpret';
import type { AnalysisChart } from '../statistics/analysisTypes';
import type { ChartPoint } from '../statistics/types';

const PLOT_FALLBACK = { width: 320, height: 180 };
const MAX_PLOTTED_POINTS = 400;

interface Range { minX: number; maxX: number; minY: number; maxY: number }

function paddedRange(values: number[]): { min: number; max: number } {
  if (!values.length) return { min: 0, max: 1 };
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (max - min < 1e-12) { min -= 1; max += 1; }
  const pad = (max - min) * 0.06;
  return { min: min - pad, max: max + pad };
}

function rangeFor(chart: Extract<AnalysisChart, { points: ChartPoint[] }>): Range {
  const xs = chart.points.map((point) => point.x);
  const ys = chart.points.map((point) => point.y);
  for (const point of chart.fitLine ?? []) { xs.push(point.x); ys.push(point.y); }
  for (const entry of chart.band ?? []) { xs.push(entry.x); ys.push(entry.lower, entry.upper); }
  if (chart.referenceY !== undefined) ys.push(chart.referenceY);
  const x = paddedRange(xs);
  const y = paddedRange(ys);
  return { minX: x.min, maxX: x.max, minY: y.min, maxY: y.max };
}

function readoutFor(chart: Extract<AnalysisChart, { points: ChartPoint[] }>, point: ChartPoint): string {
  const label = point.label ? ` (${point.label})` : '';
  return `${chart.xLabel}: ${formatStat(point.x)}, ${chart.yLabel}: ${formatStat(point.y)}${label}`;
}

interface SegmentProps { testID?: string; a: { x: number; y: number }; b: { x: number; y: number }; color: string }
/** One thin line segment drawn with plain views, so no chart library or canvas is needed. */
const ChartSegment: React.FC<SegmentProps> = ({ testID, a, b, color }) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.max(1, Math.hypot(dx, dy));
  const angle = Math.atan2(dy, dx);
  return (
    <View pointerEvents="none" testID={testID} style={[styles.segment, {
      left: a.x, top: a.y, width: length, backgroundColor: color, transform: [{ rotate: `${angle}rad` }],
    }]} />
  );
};

function strideOf(count: number): number {
  return Math.max(1, Math.ceil(count / MAX_PLOTTED_POINTS));
}

interface ScatterViewProps {
  chart: Extract<AnalysisChart, { points: ChartPoint[] }>;
  layout: { width: number; height: number };
  selected: number | null;
  onLayout: (event: LayoutChangeEvent) => void;
  onPressPlot: (event: GestureResponderEvent) => void;
  onSelect: (index: number) => void;
}

const ScatterView: React.FC<ScatterViewProps> = ({ chart, layout, selected, onLayout, onPressPlot, onSelect }) => {
  const { colors } = useTheme();
  const stride = strideOf(chart.points.length);
  const shown = chart.points.filter((_, index) => index % stride === 0);
  const range = rangeFor(chart);
  const width = layout.width;
  const height = layout.height;
  const px = (x: number) => 8 + (width - 16) * ((x - range.minX) / (range.maxX - range.minX));
  const py = (y: number) => height - 8 - (height - 16) * ((y - range.minY) / (range.maxY - range.minY));
  const selectedPoint = selected !== null ? chart.points[selected] : null;
  const fitLine = chart.fitLine ?? [];
  const segments: Array<{ a: { x: number; y: number }; b: { x: number; y: number } }> = [];
  if (chart.type === 'timeSeries' && shown.length > 1) {
    for (let i = 1; i < shown.length; i += 1) {
      segments.push({ a: { x: px(shown[i - 1].x), y: py(shown[i - 1].y) }, b: { x: px(shown[i].x), y: py(shown[i].y) } });
    }
  }
  const fitSegments = fitLine.slice(1).map((point, index) => ({
    a: { x: px(fitLine[index].x), y: py(fitLine[index].y) }, b: { x: px(point.x), y: py(point.y) },
  }));
  return (
    <>
      <Text style={[styles.title, { color: colors.text }]}>{chart.title}</Text>
      <Pressable
        testID={`${chart.testID}-plot`}
        onPress={onPressPlot}
        onLayout={onLayout}
        accessible
        accessibilityRole="button"
        accessibilityLabel={`${chart.title}. ${chart.points.length} points. Tap the plot to read the nearest point, or use the previous and next buttons.`}
        style={[styles.plot, { borderColor: colors.border, backgroundColor: colors.surface }]}
      >
        {!!chart.band && chart.band.map((entry, index) => {
          const top = py(entry.upper);
          const bottom = py(entry.lower);
          return (
            <View key={`band-${index}`} pointerEvents="none" testID={index === 0 ? `${chart.testID}-band` : undefined}
              style={[styles.band, { left: px(entry.x), top, height: Math.max(1, bottom - top), backgroundColor: colors.primary }]} />
          );
        })}
        {chart.referenceY !== undefined && (
          <View pointerEvents="none" testID={`${chart.testID}-reference`}
            style={[styles.referenceLine, { top: py(chart.referenceY), borderTopColor: colors.textMuted }]} />
        )}
        {fitSegments.map((segment, index) => (
          <ChartSegment key={`fit-${index}`} testID={index === 0 ? `${chart.testID}-fit` : undefined} a={segment.a} b={segment.b} color={colors.primary} />
        ))}
        {segments.map((segment, index) => (
          <ChartSegment key={`line-${index}`} testID={index === 0 ? `${chart.testID}-line` : undefined} a={segment.a} b={segment.b} color={colors.textSecondary} />
        ))}
        {shown.map((point, index) => {
          const originalIndex = index * stride;
          const active = selected === originalIndex;
          return (
            <View key={`${originalIndex}-${point.x}-${point.y}`} pointerEvents="none" testID={`${chart.testID}-point-${index}`}
              style={[styles.dot, active && styles.dotSelected, {
                left: px(point.x), top: py(point.y), borderColor: colors.background,
                backgroundColor: chart.highlight?.[originalIndex] ? colors.error : colors.primary,
              }]} />
          );
        })}
      </Pressable>
      <View style={styles.controls}>
        <TouchableOpacity
          onPress={() => onSelect(selected === null ? 0 : (selected - stride + chart.points.length) % chart.points.length)}
          disabled={!chart.points.length}
          style={[styles.stepButton, { borderColor: colors.border, backgroundColor: colors.surface }]}
          accessibilityRole="button" accessibilityLabel={`Previous point on ${chart.title}`}
          testID={`${chart.testID}-prev`}
        >
          <Icon name="chevron-left" size={18} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.readout, { color: colors.textSecondary }]} testID={`${chart.testID}-readout`}>
          {selectedPoint && selected !== null
            ? `Point ${selected + 1} of ${chart.points.length}: ${readoutFor(chart, selectedPoint)}`
            : `Tap the plot or use the arrows to read one of ${chart.points.length} points.`}
        </Text>
        <TouchableOpacity
          onPress={() => onSelect(selected === null ? 0 : (selected + stride) % chart.points.length)}
          disabled={!chart.points.length}
          style={[styles.stepButton, { borderColor: colors.border, backgroundColor: colors.surface }]}
          accessibilityRole="button" accessibilityLabel={`Next point on ${chart.title}`}
          testID={`${chart.testID}-next`}
        >
          <Icon name="chevron-right" size={18} color={colors.text} />
        </TouchableOpacity>
      </View>
      {!!chart.fitLabel && <Text style={[styles.caption, { color: colors.textMuted }]} testID={`${chart.testID}-fit-label`}>{chart.fitLabel}</Text>}
      <View style={styles.captionRow}>
        <Text style={[styles.caption, { color: colors.textMuted }]}>{`${chart.xLabel}: ${formatStat(range.minX)} to ${formatStat(range.maxX)}`}</Text>
        <Text style={[styles.caption, { color: colors.textMuted }]}>{`${chart.yLabel}: ${formatStat(range.minY)} to ${formatStat(range.maxY)}`}</Text>
      </View>
    </>
  );
};

interface IntervalViewProps {
  chart: Extract<AnalysisChart, { type: 'interval' }>;
  selected: number | null;
  onSelect: (index: number) => void;
}

const IntervalView: React.FC<IntervalViewProps> = ({ chart, selected, onSelect }) => {
  const { colors } = useTheme();
  const values = chart.intervals.flatMap((interval) => [interval.lower, interval.upper]);
  if (chart.referenceX !== undefined) values.push(chart.referenceX);
  const range = paddedRange(values);
  const position = (value: number) => 100 * ((value - range.min) / (range.max - range.min));
  const active = selected !== null ? chart.intervals[selected] : null;
  return (
    <>
      <Text style={[styles.title, { color: colors.text }]}>{chart.title}</Text>
      <View style={[styles.intervalCard, { borderColor: colors.border, backgroundColor: colors.surface }]}>
        {chart.intervals.map((interval, index) => {
          const left = Math.max(0, Math.min(100, position(interval.lower)));
          const right = Math.max(0, Math.min(100, position(interval.upper)));
          const isActive = selected === index;
          return (
            <Pressable
              key={`${interval.label}-${index}`}
              onPress={() => onSelect(index)}
              style={[styles.intervalRow, isActive && { backgroundColor: colors.surfaceHover }]}
              accessibilityRole="button"
              accessibilityLabel={`${interval.label}: estimate ${formatStat(interval.estimate)}, interval ${formatStat(interval.lower)} to ${formatStat(interval.upper)}`}
              accessibilityState={{ selected: isActive }}
              testID={`${chart.testID}-interval-${index}`}
            >
              <Text style={[styles.intervalLabel, { color: colors.text }]}>{interval.label}</Text>
              <Text style={[styles.intervalValue, { color: colors.textSecondary }]}>
                {`${formatStat(interval.estimate)} (${formatStat(interval.lower)} to ${formatStat(interval.upper)})`}
              </Text>
              <View style={[styles.track, { backgroundColor: colors.border }]}>
                <View style={[styles.rangeBar, { left: `${left}%`, width: `${Math.max(1, right - left)}%`, backgroundColor: colors.primary }]} />
                <View style={[styles.estimateDot, { left: `${Math.max(0, Math.min(100, position(interval.estimate)))}%`, backgroundColor: colors.text }]} />
              </View>
            </Pressable>
          );
        })}
        {!!active && (
          <Text style={[styles.readout, { color: colors.textSecondary }]} testID={`${chart.testID}-readout`}>
            {`${active.label}: ${formatStat(active.estimate)}, ${chart.xLabel} ${formatStat(active.lower)} to ${formatStat(active.upper)}.`}
          </Text>
        )}
        <View style={styles.captionRow}>
          <Text style={[styles.caption, { color: colors.textMuted }]}>{`${chart.xLabel}: ${formatStat(range.min)} to ${formatStat(range.max)}`}</Text>
          <Text style={[styles.caption, { color: colors.textMuted }]}>Tap a row to read it.</Text>
        </View>
      </View>
    </>
  );
};

/** Render any shared analysis chart with keyboard/button and tap selection. */
export const AnalysisChartView: React.FC<{ chart: AnalysisChart }> = ({ chart }) => {
  const [selected, setSelected] = useState<number | null>(null);
  const [layout, setLayout] = useState(PLOT_FALLBACK);
  const stride = useMemo(() => ('points' in chart ? strideOf(chart.points.length) : 1), [chart]);
  if (chart.type === 'interval') {
    return <IntervalView chart={chart} selected={selected} onSelect={setSelected} />;
  }
  const onPressPlot = (event: GestureResponderEvent) => {
    if (!chart.points.length) return;
    const { locationX, locationY } = event.nativeEvent;
    const range = rangeFor(chart);
    let best = 0;
    let bestDistance = Infinity;
    chart.points.forEach((point, index) => {
      const x = 8 + (layout.width - 16) * ((point.x - range.minX) / (range.maxX - range.minX));
      const y = layout.height - 8 - (layout.height - 16) * ((point.y - range.minY) / (range.maxY - range.minY));
      const distance = (x - locationX) ** 2 + (y - locationY) ** 2;
      if (distance < bestDistance) { bestDistance = distance; best = index; }
    });
    setSelected(best);
  };
  const onSelect = (index: number) => setSelected(Math.max(0, Math.min(chart.points.length - 1, Math.floor(index / stride) * stride)));
  return (
    <View testID={chart.testID}>
      <ScatterView
        chart={chart} layout={layout} selected={selected}
        onLayout={(event) => setLayout({ width: Math.max(120, event.nativeEvent.layout.width), height: Math.max(120, event.nativeEvent.layout.height) })}
        onPressPlot={onPressPlot} onSelect={onSelect}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  title: { ...TYPOGRAPHY.bodySmall, marginBottom: SPACING.xs },
  plot: { height: 180, borderWidth: 1, borderRadius: 8, position: 'relative', overflow: 'hidden' },
  dot: { position: 'absolute', width: 8, height: 8, borderRadius: 4, marginLeft: -4, marginTop: -4 },
  dotSelected: { width: 14, height: 14, borderRadius: 7, marginLeft: -7, marginTop: -7, borderWidth: 2 },
  segment: { position: 'absolute', height: 2, marginTop: -1 },
  band: { position: 'absolute', width: 3, marginLeft: -1.5, opacity: 0.25 },
  referenceLine: { position: 'absolute', left: 0, right: 0, borderTopWidth: 1, borderStyle: 'dashed' },
  controls: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, marginTop: SPACING.xs },
  stepButton: { width: SIZES.touchTarget, height: SIZES.touchTarget, borderWidth: 1, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  readout: { ...TYPOGRAPHY.meta, flex: 1 },
  captionRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: SPACING.xs, marginTop: SPACING.xs },
  caption: { ...TYPOGRAPHY.meta },
  intervalCard: { borderWidth: 1, borderRadius: 8, padding: SPACING.sm, gap: SPACING.xs },
  intervalRow: { minHeight: SIZES.touchTarget, justifyContent: 'center', gap: 4, paddingVertical: SPACING.xs, paddingHorizontal: SPACING.sm, borderRadius: 6 },
  intervalLabel: { ...TYPOGRAPHY.bodySmall },
  intervalValue: { ...TYPOGRAPHY.meta },
  track: { height: 10, borderRadius: 5, position: 'relative', overflow: 'hidden' },
  rangeBar: { position: 'absolute', top: 2, height: 6, borderRadius: 3 },
  estimateDot: { position: 'absolute', top: 0, width: 10, height: 10, borderRadius: 5, marginLeft: -5 },
});
