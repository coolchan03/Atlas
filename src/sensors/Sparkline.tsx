/**
 * A small live graph for a sensor: the last half minute as one line per value (x, y and z for motion sensors), scaled to fit.
 * It shows movement at a glance, so the numbers themselves can stay few and rounded.
 */
import React, { useState } from 'react';
import { View } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';

interface Props {
  points: number[][];
  colors: string[];
  height?: number;
  testID?: string;
}

/** Each line's points as "x,y" pairs across width by height, sharing one scale; a flat reading sits in the middle. */
export function sparkPaths(points: number[][], box: { width: number; height: number; slots: number }): string[] {
  const { width, height, slots } = box;
  const lines = points[0]?.length ?? 0;
  const all = points.flat().filter(Number.isFinite);
  if (!lines || !all.length || width <= 0) return [];
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const pad = 2;
  const span = hi - lo;
  const y = (v: number): number => (span < 1e-9 ? height / 2 : pad + (1 - (v - lo) / span) * (height - pad * 2));
  const step = width / Math.max(1, slots - 1);
  const start = width - step * (points.length - 1);
  return Array.from({ length: lines }, (_, line) =>
    points.map((p, i) => `${Math.round((start + i * step) * 10) / 10},${Math.round(y(p[line]) * 10) / 10}`).join(' '));
}

export const Sparkline: React.FC<Props & { slots: number }> = ({ points, colors, height = 40, slots, testID }) => {
  const [width, setWidth] = useState(0);
  const paths = sparkPaths(points, { width, height, slots });
  return (
    <View style={{ height }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} testID={testID} accessibilityLabel="Live graph of the last half minute">
      {width > 0 && (
        <Svg width={width} height={height}>
          {paths.map((d, i) => <Polyline key={i} points={d} fill="none" stroke={colors[i % colors.length]} strokeWidth={1.5} strokeLinejoin="round" />)}
        </Svg>
      )}
    </View>
  );
};
