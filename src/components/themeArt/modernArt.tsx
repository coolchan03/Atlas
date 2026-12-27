/**
 * Modern motifs drawn at the edges of a screen:
 * - Aero glass: soft blurred colour blobs, glossy bubbles, a wind swirl and a water droplet.
 * - Neon night: a glow blob and a light grid.
 * - iOS: a small dot grid and soft bars.
 * - Material You: overlapping tonal circles and a leaf.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, G, Line, Path, RadialGradient, Stop } from 'react-native-svg';
import { AERO_HUES, glaze } from '../../design/hues';
import { dataProps, opacityFor, type ArtProps } from './common';

const styles = StyleSheet.create({
  topRight: { position: 'absolute', right: 0, top: 0 },
  bottomLeft: { position: 'absolute', left: 0, bottom: 0 },
  box300: { width: 300, height: 250 },
  box220: { width: 220, height: 150 },
  softCorner: { right: 14, top: 52 },
  softFoot: { left: 14, bottom: 14 },
});

const Bubble: React.FC<{ cx: number; cy: number; r: number }> = ({ cx, cy, r }) => (
  <G>
    <Circle cx={cx} cy={cy} r={r} fill={glaze(0.1)} stroke={glaze(0.62)} strokeWidth={1.2} />
    <Path d={`M${cx - r * 0.5} ${cy - r * 0.2} A ${r * 0.58} ${r * 0.58} 0 0 1 ${cx - r * 0.05} ${cy - r * 0.6}`} fill="none" stroke={glaze(0.92)} strokeWidth={1.4} strokeLinecap="round" />
    <Circle cx={cx + r * 0.45} cy={cy + r * 0.45} r={Math.max(1, r * 0.12)} fill={glaze(0.65)} />
  </G>
);

export const AeroArt: React.FC<ArtProps> = ({ colors, isDark, effects }) => {
  const drop = opacityFor(isDark, 0.42, 0.5);
  return (
    <>
      <View style={[styles.topRight, styles.box300]} testID="theme-aero-glow-top" {...dataProps(effects ? { aeroBlur: 'true' } : undefined)}>
        <Svg width={300} height={250} viewBox="0 0 300 250">
          <Defs>
            <RadialGradient id="aeroGlowLight" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={AERO_HUES.sky} stopOpacity="0.55" />
              <Stop offset="0.55" stopColor={AERO_HUES.ice} stopOpacity="0.25" />
              <Stop offset="1" stopColor={AERO_HUES.ice} stopOpacity="0" />
            </RadialGradient>
            <RadialGradient id="aeroGlowDark" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={AERO_HUES.blue} stopOpacity="0.6" />
              <Stop offset="0.55" stopColor={AERO_HUES.deepBlue} stopOpacity="0.28" />
              <Stop offset="1" stopColor={AERO_HUES.deepBlue} stopOpacity="0" />
            </RadialGradient>
            <RadialGradient id="aeroPink" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={AERO_HUES.pink} stopOpacity={isDark ? '0.34' : '0.55'} />
              <Stop offset="1" stopColor={AERO_HUES.pink} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx={160} cy={90} r={170} fill={isDark ? 'url(#aeroGlowDark)' : 'url(#aeroGlowLight)'} />
          <Circle cx={258} cy={38} r={86} fill="url(#aeroPink)" />
        </Svg>
      </View>
      <View style={[styles.topRight, styles.box300]}>
        <Svg width={300} height={250} viewBox="0 0 300 250">
          <Bubble cx={246} cy={58} r={30} />
          <Bubble cx={196} cy={122} r={17} />
          <Bubble cx={272} cy={138} r={10} />
          <Bubble cx={156} cy={36} r={8} />
          <G stroke={glaze(0.55)} strokeWidth={1.5} fill="none" strokeLinecap="round" opacity={drop}>
            <Path d="M84 100 q 18 -16 36 0 t 36 0 t 36 0" />
            <Path d="M108 122 q 15 -12 30 0 t 30 0" />
          </G>
          <Path d="M224 168 q 22 -16 44 0 q -22 16 -44 0 Z" fill="none" stroke={colors.primary} strokeWidth={1.4} opacity={opacityFor(isDark, 0.35, 0.45)} />
          <Path d="M226 168 q 22 8 42 0" fill="none" stroke={colors.primary} strokeWidth={1.2} opacity={opacityFor(isDark, 0.3, 0.4)} />
        </Svg>
      </View>
      <View style={[styles.bottomLeft, styles.box300]} testID="theme-aero-glow-bottom" {...dataProps(effects ? { aeroBlur: 'true' } : undefined)}>
        <Svg width={300} height={200} viewBox="0 0 300 200">
          <Defs>
            <RadialGradient id="aeroTeal" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={AERO_HUES.teal} stopOpacity={isDark ? '0.34' : '0.45'} />
              <Stop offset="1" stopColor={AERO_HUES.teal} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx={80} cy={150} r={150} fill="url(#aeroTeal)" />
        </Svg>
      </View>
      <View style={[styles.bottomLeft, styles.box300]}>
        <Svg width={300} height={200} viewBox="0 0 300 200">
          <Bubble cx={52} cy={152} r={24} />
          <Bubble cx={112} cy={174} r={12} />
          <Bubble cx={30} cy={118} r={8} />
          <G fill="none" stroke={glaze(0.5)} strokeWidth={1.4} strokeLinecap="round" opacity={drop}>
            <Path d="M150 176 q 18 -14 36 0 t 36 0 t 36 0" />
            <Path d="M168 158 q 14 -10 28 0 t 28 0" />
          </G>
          <Path d="M246 132 q 10 -18 20 0 q -2 14 -10 18 q -8 -4 -10 -18 Z" fill="none" stroke={colors.primary} strokeWidth={1.4} opacity={opacityFor(isDark, 0.35, 0.45)} />
        </Svg>
      </View>
    </>
  );
};

export const NeonArt: React.FC<ArtProps> = ({ colors, isDark }) => {
  const grid: React.ReactNode[] = [];
  for (let i = 0; i < 6; i++) grid.push(<Line key={`v${i}`} x1={150 + i * 30} y1={0} x2={90 + i * 30} y2={170} stroke={colors.primary} strokeWidth={1} opacity={0.16} />);
  for (let i = 0; i < 5; i++) grid.push(<Line key={`h${i}`} x1={40} y1={26 + i * 30} x2={290} y2={26 + i * 30} stroke={colors.primary} strokeWidth={1} opacity={0.12} />);
  return (
    <>
      <View testID="theme-neon-glow" style={[styles.topRight, styles.box300]} {...dataProps({ neonGlow: 'true' })}>
        <Svg width={300} height={200} viewBox="0 0 300 200">
          <Defs>
            <RadialGradient id="neonGlow" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={colors.primary} stopOpacity={isDark ? '0.5' : '0.34'} />
              <Stop offset="1" stopColor={colors.primary} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx={230} cy={50} r={160} fill="url(#neonGlow)" />
        </Svg>
      </View>
      <View style={[styles.topRight, styles.box300]}>
        <Svg width={300} height={170} viewBox="0 0 300 170">{grid}</Svg>
      </View>
    </>
  );
};

export const SoftArt: React.FC<ArtProps> = ({ colors, isDark }) => {
  const op = opacityFor(isDark, 0.16, 0.22);
  const dots: React.ReactNode[] = [];
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 6; col++) dots.push(<Circle key={`${row}-${col}`} cx={12 + col * 14} cy={12 + row * 14} r={1.6} fill={colors.primary} opacity={op} />);
  }
  return (
    <>
      <View style={[styles.topRight, styles.softCorner]}>
        <Svg width={84} height={70} viewBox="0 0 84 70">{dots}</Svg>
      </View>
      <View style={[styles.bottomLeft, styles.softFoot]}>
        <Svg width={70} height={56} viewBox="0 0 70 56">
          {Array.from({ length: 3 }, (_, row) => (
            <Line key={row} x1={0} x2={60 - row * 14} y1={12 + row * 12} y2={12 + row * 12} stroke={colors.primary} strokeWidth={2} strokeLinecap="round" opacity={op - row * 0.04} />
          ))}
        </Svg>
      </View>
    </>
  );
};

export const MaterialArt: React.FC<ArtProps> = ({ colors, isDark }) => {
  const line = opacityFor(isDark, 0.14, 0.22);
  const strong = opacityFor(isDark, 0.24, 0.34);
  return (
    <>
      <View style={[styles.topRight, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <Circle cx={176} cy={52} r={38} fill={colors.primary} fillOpacity={0.1} stroke={colors.primary} strokeWidth={1.3} opacity={strong} />
          <Circle cx={148} cy={80} r={26} fill={colors.primaryLight} fillOpacity={0.12} stroke={colors.primary} strokeWidth={1.2} opacity={line} />
          <Circle cx={202} cy={94} r={16} fill={colors.primary} fillOpacity={0.14} />
        </Svg>
      </View>
      <View style={[styles.bottomLeft, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <G fill="none" stroke={colors.primary} strokeLinejoin="round" opacity={strong}>
            <Path d="M62 132 C44 108 46 78 72 60 C96 78 100 108 80 132 C74 138 68 138 62 132 Z" strokeWidth={1.6} />
            <Path d="M70 124 C70 102 72 84 72 66" strokeWidth={1.3} opacity={0.7} />
          </G>
          <Circle cx={132} cy={112} r={10} fill={colors.primary} fillOpacity={0.12} />
          <Circle cx={156} cy={94} r={5} fill={colors.primary} fillOpacity={0.16} />
        </Svg>
      </View>
    </>
  );
};
