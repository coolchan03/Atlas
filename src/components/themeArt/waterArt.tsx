/**
 * Water motifs drawn at the edges of a screen:
 * - Atlantis: tide lines, bubbles and a scallop shell watermark.
 * - Ocean: small fish, bubbles, coral and short waves.
 * - Navy: a compass rose and nautical stars.
 * - Rosewater: a rose bloom, petals, a water drop and ripples.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Path, Polygon } from 'react-native-svg';
import { opacityFor, Sparkle, starPolygon, type ArtProps } from './common';

const styles = StyleSheet.create({
  topRight: { position: 'absolute', right: 0, top: 0 },
  bottomLeft: { position: 'absolute', left: 0, bottom: 0 },
  box220: { width: 220, height: 150 },
});

/** Rows of small tide waves. `x` shifts the first wave and `rows` sets how many rows draw. */
const WaveLines: React.FC<{ x: number; y: number; rows: number; color: string; opacity: number }> = ({ x, y, rows, color, opacity }) => (
  <G>
    {Array.from({ length: rows }, (_, i) => (
      <Path
        key={i}
        d={`M${x} ${y + i * 14} q 15 -9 30 0 t 30 0 t 30 0 t 30 0 t 30 0 t 30 0 t 30 0`}
        fill="none"
        stroke={color}
        strokeWidth={1.4}
        strokeLinecap="round"
        opacity={opacity - i * 0.015}
      />
    ))}
  </G>
);

const ShellWatermark: React.FC<{ color: string; opacity: number }> = ({ color, opacity }) => (
  <G stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" fill="none" opacity={opacity}>
    <Path d="M62 88 C34 79 18 58 22 38 C38 40 51 51 62 68 C73 51 86 40 102 38 C106 58 90 79 62 88 Z" />
    <Path d="M62 88 L62 66" />
    <Path d="M62 88 L41 52" />
    <Path d="M62 88 L83 52" />
    <Path d="M62 88 L29 49" />
    <Path d="M62 88 L95 49" />
    <Path d="M50 90 Q62 84 74 90" />
  </G>
);

export const AtlantisArt: React.FC<ArtProps> = ({ colors, isDark }) => {
  const line = opacityFor(isDark, 0.13, 0.2);
  const shell = opacityFor(isDark, 0.09, 0.15);
  const bubbles = [{ cx: 178, cy: 74, r: 3 }, { cx: 156, cy: 96, r: 5 }, { cx: 192, cy: 118, r: 2.2 }];
  return (
    <>
      <View style={[styles.topRight, styles.box220]}>
        <Svg width={220} height={140} viewBox="0 0 220 140">
          <WaveLines x={8} y={24} rows={3} color={colors.primary} opacity={line} />
          {bubbles.map((b, i) => (
            <Circle key={i} cx={b.cx} cy={b.cy} r={b.r} fill="none" stroke={colors.primary} strokeWidth={1.2} opacity={line + 0.06} />
          ))}
        </Svg>
      </View>
      <View style={[styles.bottomLeft, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <G transform="translate(118 44) scale(0.86)"><ShellWatermark color={colors.primary} opacity={shell} /></G>
          <WaveLines x={-10} y={112} rows={3} color={colors.primary} opacity={line} />
        </Svg>
      </View>
    </>
  );
};

const Fish: React.FC<{ x: number; y: number; size: number; flip?: boolean; color: string; opacity: number }> = ({ x, y, size, flip, color, opacity }) => (
  <G transform={`translate(${x} ${y}) scale(${flip ? -size : size} ${size})`} opacity={opacity}>
    <Path d="M0 0 C6 -8 18 -8 24 0 C18 8 6 8 0 0 Z" fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" />
    <Path d="M0 0 L-8 -6 L-8 6 Z" fill="none" stroke={color} strokeWidth={1.4} strokeLinejoin="round" />
    <Circle cx={18} cy={-2} r={1.4} fill={color} />
  </G>
);

export const OceanArt: React.FC<ArtProps> = ({ colors, isDark }) => {
  const line = opacityFor(isDark, 0.13, 0.2);
  const strong = opacityFor(isDark, 0.22, 0.32);
  return (
    <>
      <View style={[styles.topRight, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <Fish x={76} y={46} size={1.4} color={colors.primary} opacity={strong} />
          <Fish x={196} y={78} size={1.1} flip color={colors.primary} opacity={line + 0.06} />
          <Fish x={214} y={34} size={0.9} color={colors.primaryLight} opacity={line} />
          <Circle cx={136} cy={76} r={2.4} fill="none" stroke={colors.primary} strokeWidth={1} opacity={line} />
          <Circle cx={148} cy={88} r={1.6} fill="none" stroke={colors.primary} strokeWidth={1} opacity={line} />
          <WaveLines x={6} y={122} rows={2} color={colors.primary} opacity={line} />
        </Svg>
      </View>
      <View style={[styles.bottomLeft, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <G stroke={colors.primary} strokeWidth={1.8} strokeLinecap="round" fill="none" opacity={strong}>
            <Path d="M48 136 C46 112 40 96 30 82" />
            <Path d="M42 106 C50 94 58 86 70 80" />
            <Path d="M80 136 C80 116 88 100 102 88" />
            <Path d="M88 116 C80 106 74 98 70 88" />
          </G>
          <WaveLines x={-10} y={132} rows={2} color={colors.primary} opacity={line} />
        </Svg>
      </View>
    </>
  );
};

const Compass: React.FC<{ x: number; y: number; size: number; color: string; opacity: number }> = ({ x, y, size, color, opacity }) => (
  <G transform={`translate(${x} ${y}) scale(${size})`} opacity={opacity} fill="none" stroke={color} strokeWidth={1.4} strokeLinejoin="round">
    <Circle cx={0} cy={0} r={36} />
    <Circle cx={0} cy={0} r={26} strokeWidth={1} />
    <Polygon points={starPolygon({ cx: 0, cy: 0, outer: 34, inner: 7, points: 4 })} fill={color} fillOpacity={0.25} />
    <Polygon points={starPolygon({ cx: 0, cy: 0, outer: 22, inner: 5, points: 4 })} transform="rotate(45)" />
  </G>
);

export const NavyArt: React.FC<ArtProps> = ({ colors, isDark }) => {
  const line = opacityFor(isDark, 0.15, 0.23);
  const strong = opacityFor(isDark, 0.26, 0.36);
  return (
    <>
      <View style={[styles.topRight, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <Sparkle x={168} y={40} size={13} color={colors.primary} opacity={strong} />
          <Sparkle x={202} y={68} size={7} color={colors.primary} opacity={line} />
          <Sparkle x={134} y={74} size={5} color={colors.primaryLight} opacity={line} />
          <Circle cx={182} cy={96} r={1.8} fill={colors.primary} opacity={line} />
          <Circle cx={118} cy={44} r={1.6} fill={colors.primary} opacity={line} />
        </Svg>
      </View>
      <View style={[styles.bottomLeft, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <Compass x={66} y={84} size={1} color={colors.primary} opacity={strong} />
          <WaveLines x={-4} y={132} rows={2} color={colors.primary} opacity={line} />
        </Svg>
      </View>
    </>
  );
};

const Rose: React.FC<{ x: number; y: number; size: number; color: string; opacity: number }> = ({ x, y, size, color, opacity }) => (
  <G transform={`translate(${x} ${y}) scale(${size})`} opacity={opacity} fill="none" stroke={color} strokeWidth={1.6} strokeLinecap="round">
    <Path d="M2 8 C-18 4 -26 -14 -13 -25 C-4 -32 8 -28 12 -19 C18 -28 32 -26 34 -13 C36 0 24 10 10 8" />
    <Path d="M10 8 C4 26 -8 34 -18 38" />
    <Path d="M-2 18 C8 20 16 16 22 10" />
    <Path d="M3 3 C-7 1 -10 -9 -3 -14 C4 -18 10 -12 8 -6 C7 -1 0 0 -2 -5 C-3 -8 0 -10 3 -9" />
  </G>
);

export const RosewaterArt: React.FC<ArtProps> = ({ colors, isDark }) => {
  const line = opacityFor(isDark, 0.14, 0.22);
  const strong = opacityFor(isDark, 0.24, 0.35);
  return (
    <>
      <View style={[styles.topRight, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <Rose x={164} y={54} size={1.15} color={colors.primary} opacity={strong} />
          <Circle cx={124} cy={36} r={2.2} fill={colors.primary} opacity={line} />
          <Circle cx={206} cy={92} r={1.8} fill={colors.primary} opacity={line} />
        </Svg>
      </View>
      <View style={[styles.bottomLeft, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <G fill="none" stroke={colors.primary} strokeWidth={1.4} strokeLinejoin="round" opacity={strong}>
            <Path d="M44 96 C54 108 56 118 48 124 C40 130 30 126 30 116 C30 108 36 102 44 96 Z" />
            <Path d="M86 72 C98 58 112 58 122 72 C110 84 96 84 86 72 Z" />
            <Path d="M140 112 C148 104 156 104 164 112 C156 120 148 120 140 112 Z" />
          </G>
          <G fill="none" stroke={colors.primary} strokeWidth={1.3} opacity={line}>
            <Circle cx={44} cy={132} r={18} />
            <Circle cx={44} cy={132} r={11} />
          </G>
        </Svg>
      </View>
    </>
  );
};
