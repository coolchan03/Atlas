/** Shared pieces for the per-theme decorations drawn at the edges of every screen. */
import React from 'react';
import { G, Path, Rect } from 'react-native-svg';
import type { ThemeColors } from '../../theme';

export interface ArtProps { colors: ThemeColors; isDark: boolean; effects?: boolean }

export const opacityFor = (isDark: boolean, light: number, dark: number) => (isDark ? dark : light);

/** RN dataSet helper for web-only attributes. */
export const dataProps = (map: Record<string, string> | undefined) => (map ? { dataSet: map } as object : {});

/** Four-point sparkle used by the night, sky and sparkle motifs. */
export const Sparkle: React.FC<{ x: number; y: number; size: number; color: string; opacity: number }> = ({ x, y, size, color, opacity }) => (
  <Path
    d={`M${x} ${y - size} Q${x} ${y} ${x + size} ${y} Q${x} ${y} ${x} ${y + size} Q${x} ${y} ${x - size} ${y} Q${x} ${y} ${x} ${y - size} Z`}
    fill={color}
    opacity={opacity}
  />
);

/** Points for a star polygon: alternate outer and inner radius around a centre. */
export const starPolygon = (o: { cx: number; cy: number; outer: number; inner: number; points: number }) =>
  Array.from({ length: o.points * 2 }, (_, i) => {
    const r = i % 2 === 0 ? o.outer : o.inner;
    const a = (Math.PI * i) / o.points - Math.PI / 2;
    return `${(o.cx + Math.cos(a) * r).toFixed(1)},${(o.cy + Math.sin(a) * r).toFixed(1)}`;
  }).join(' ');

/** Pixels from rows of "1" (filled) and "0" (empty), for the 8-bit motifs. */
export const PixelGrid: React.FC<{ rows: string[]; x: number; y: number; cell: number; color: string; opacity: number }> = ({ rows, x, y, cell, color, opacity }) => (
  <G opacity={opacity}>
    {rows.flatMap((row, r) => row.split('').map((on, c) => (on === '1'
      ? <Rect key={`${r}-${c}`} x={x + c * cell} y={y + r * cell} width={cell} height={cell} fill={color} />
      : null)))}
  </G>
);
