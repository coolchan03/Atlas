import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme';
import { CHART_SERIES } from '../../design/hues';
import { SPACING, TYPOGRAPHY } from '../../constants';
import type { ChartSeries, ChartSpec } from '../../study/chartTypes';

export interface DrawProps { spec: ChartSpec; fmt: (v: number) => string }
export type Draw = React.FC<DrawProps>;

/** The most labels listed in words under a drawing; longer ones are read through Numbers. */
export const LISTED = 8;
export const useSeriesColors = (): string[] => CHART_SERIES[useTheme().isDark ? 'dark' : 'light'];
export const seriesOf = (spec: ChartSpec): ChartSeries[] => spec.series ?? [{ name: spec.title, values: spec.values }];

// Used by the other drawing files, so the lint rule for styles unused in this file does not apply.
const SHARED = {
  row: { flexDirection: 'row', alignItems: 'center', marginTop: SPACING.xs, gap: SPACING.sm },
  group: { marginTop: SPACING.sm },
  dot: { width: 10, height: 10, borderRadius: 5 },
  track: { flex: 1, height: 10, borderRadius: 5, overflow: 'hidden' },
  fill: { height: 10, borderRadius: 5 },
  between: { flexDirection: 'row', justifyContent: 'space-between', gap: SPACING.sm },
  center: { alignItems: 'center' },
  text: { ...TYPOGRAPHY.bodySmall },
  meta: { ...TYPOGRAPHY.meta },
} as const;
export const shared = StyleSheet.create(SHARED);

export const Label: React.FC<{ text: React.ReactNode; tone?: 'text' | 'textSecondary' | 'textMuted' }> = ({ text, tone = 'text' }) => {
  const { colors } = useTheme();
  return <Text style={[shared.text, { color: colors[tone] }]}>{text}</Text>;
};

export const Dot: React.FC<{ color: string }> = ({ color }) => <View style={[shared.dot, { backgroundColor: color }]} />;

/** A horizontal bar on a track. `from` and `width` are shares of the track, 0 to 1. */
export const Track: React.FC<{ color: string; width: number; from?: number }> = ({ color, width, from = 0 }) => {
  const { colors } = useTheme();
  return (
    <View style={[shared.track, { backgroundColor: colors.surfaceLight }]}>
      <View style={[shared.fill, { marginLeft: `${from * 100}%`, width: `${Math.max(1, width * 100)}%`, backgroundColor: color }]} />
    </View>
  );
};
