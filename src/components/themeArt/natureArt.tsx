/**
 * Nature motifs drawn at the edges of a screen:
 * - Forest: pine trees and a leafy branch.
 * - Mint: mint leaves and small plus sparkles.
 * - Sakura: five-petal blossoms and falling petals.
 * - Lavender: lavender sprigs and sparkles.
 * - Peach: soft rings and a peach with a leaf.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Line, Path } from 'react-native-svg';
import { opacityFor, Sparkle, type ArtProps } from './common';

const styles = StyleSheet.create({
  topRight: { position: 'absolute', right: 0, top: 0 },
  bottomLeft: { position: 'absolute', left: 0, bottom: 0 },
  box220: { width: 220, height: 150 },
});

const Pine: React.FC<{ x: number; y: number; size: number; color: string; opacity: number }> = ({ x, y, size, color, opacity }) => (
  <G transform={`translate(${x} ${y}) scale(${size})`} opacity={opacity} fill="none" stroke={color} strokeWidth={1.4} strokeLinejoin="round">
    <Path d="M0 -28 L14 -8 L7 -8 L20 12 L-20 12 L-7 -8 L-14 -8 Z" />
    <Path d="M0 12 L0 24" />
  </G>
);

export const ForestArt: React.FC<ArtProps> = ({ colors, isDark }) => {
  const line = opacityFor(isDark, 0.14, 0.22);
  const strong = opacityFor(isDark, 0.24, 0.35);
  return (
    <>
      <View style={[styles.topRight, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <Pine x={160} y={48} size={1.1} color={colors.primary} opacity={strong} />
          <Pine x={196} y={62} size={0.8} color={colors.primary} opacity={line + 0.06} />
          <Pine x={130} y={68} size={0.65} color={colors.primaryLight} opacity={line} />
          <Circle cx={118} cy={32} r={2} fill={colors.primary} opacity={line} />
          <Circle cx={212} cy={28} r={1.6} fill={colors.primary} opacity={line} />
        </Svg>
      </View>
      <View style={[styles.bottomLeft, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <G fill="none" stroke={colors.primary} strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" opacity={strong}>
            <Path d="M26 138 Q68 110 122 92" />
            <Path d="M66 116 C58 102 64 92 78 88 C80 100 76 110 66 116 Z" />
            <Path d="M86 106 C92 92 104 88 116 92 C110 102 100 108 86 106 Z" />
            <Path d="M108 96 C112 82 124 74 136 78 C130 88 122 94 108 96 Z" />
            <Path d="M44 130 C36 120 38 110 48 104 C54 114 52 124 44 130 Z" />
          </G>
        </Svg>
      </View>
    </>
  );
};

const Plus: React.FC<{ x: number; y: number; size: number; color: string; opacity: number }> = ({ x, y, size, color, opacity }) => (
  <G transform={`translate(${x} ${y})`} stroke={color} strokeWidth={1.6} strokeLinecap="round" opacity={opacity}>
    <Line x1={-size} y1={0} x2={size} y2={0} />
    <Line x1={0} y1={-size} x2={0} y2={size} />
  </G>
);

export const MintArt: React.FC<ArtProps> = ({ colors, isDark }) => {
  const line = opacityFor(isDark, 0.14, 0.22);
  const strong = opacityFor(isDark, 0.24, 0.35);
  return (
    <>
      <View style={[styles.topRight, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <G fill="none" stroke={colors.primary} strokeWidth={1.5} strokeLinejoin="round" opacity={strong}>
            <G transform="translate(170 86) rotate(24)">
              <Path d="M0 0 C-18 -8 -22 -28 0 -38 C22 -28 18 -8 0 0 Z" />
              <Path d="M0 -4 L0 -30 M0 -12 L-8 -20 M0 -18 L8 -24" strokeWidth={1.1} />
            </G>
            <G transform="translate(170 86) rotate(-38)">
              <Path d="M0 0 C-16 -7 -20 -25 0 -34 C20 -25 16 -7 0 0 Z" />
              <Path d="M0 -4 L0 -27" strokeWidth={1.1} />
            </G>
          </G>
        </Svg>
      </View>
      <View style={[styles.bottomLeft, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <Plus x={40} y={112} size={10} color={colors.primary} opacity={strong} />
          <Plus x={78} y={86} size={6} color={colors.primary} opacity={line} />
          <Plus x={110} y={124} size={7} color={colors.primaryLight} opacity={line} />
          <Circle cx={64} cy={130} r={2.4} fill="none" stroke={colors.primary} strokeWidth={1.2} opacity={line} />
          <Circle cx={140} cy={100} r={1.8} fill={colors.primary} opacity={line} />
        </Svg>
      </View>
    </>
  );
};

const Blossom: React.FC<{ x: number; y: number; size: number; color: string; opacity: number }> = ({ x, y, size, color, opacity }) => (
  <G transform={`translate(${x} ${y}) scale(${size})`} opacity={opacity} fill="none" stroke={color} strokeWidth={1.3}>
    {Array.from({ length: 5 }, (_, i) => (
      <Path key={i} d="M0 0 C-7 -8 -6 -20 0 -24 C6 -20 7 -8 0 0 Z" transform={`rotate(${i * 72})`} />
    ))}
    <Circle cx={0} cy={0} r={3} fill={color} />
  </G>
);

export const SakuraArt: React.FC<ArtProps> = ({ colors, isDark }) => {
  const line = opacityFor(isDark, 0.14, 0.22);
  const strong = opacityFor(isDark, 0.24, 0.35);
  return (
    <>
      <View style={[styles.topRight, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <Blossom x={172} y={54} size={1.15} color={colors.primary} opacity={strong} />
          <Blossom x={138} y={92} size={0.6} color={colors.primaryLight} opacity={line + 0.06} />
          <G fill="none" stroke={colors.primary} strokeWidth={1.2} opacity={line} strokeLinejoin="round">
            <Path d="M204 30 q 10 -12 20 0 q -10 8 -20 0 Z" />
          </G>
        </Svg>
      </View>
      <View style={[styles.bottomLeft, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <G fill="none" stroke={colors.primary} strokeWidth={1.3} strokeLinejoin="round" opacity={strong}>
            <Path d="M44 74 q 12 -14 24 0 q -12 10 -24 0 Z" />
            <Path d="M88 108 q 10 -12 20 0 q -10 8 -20 0 Z" />
            <Path d="M126 132 q 8 -10 16 0 q -8 6 -16 0 Z" />
          </G>
          <G fill={colors.primary} opacity={line}>
            <Circle cx={70} cy={130} r={2.2} />
            <Circle cx={112} cy={82} r={1.8} />
            <Circle cx={148} cy={110} r={1.6} />
          </G>
        </Svg>
      </View>
    </>
  );
};

const Sprig: React.FC<{ x: number; y: number; size: number; color: string; opacity: number }> = ({ x, y, size, color, opacity }) => (
  <G transform={`translate(${x} ${y}) scale(${size})`} opacity={opacity} fill="none" stroke={color} strokeWidth={1.3} strokeLinecap="round">
    <Path d="M0 0 Q-4 -30 2 -58" />
    {Array.from({ length: 6 }, (_, i) => (
      <Path key={`l${i}`} d="M-1 -16 C-9 -19 -10 -25 -4 -26 C0 -24 0 -20 -1 -16 Z" transform={`translate(0 ${-i * 8})`} />
    ))}
    {Array.from({ length: 5 }, (_, i) => (
      <Path key={`r${i}`} d="M0 -20 C8 -23 9 -29 3 -30 C-1 -28 -1 -24 0 -20 Z" transform={`translate(0 ${-i * 8})`} />
    ))}
  </G>
);

export const LavenderArt: React.FC<ArtProps> = ({ colors, isDark }) => {
  const line = opacityFor(isDark, 0.14, 0.22);
  const strong = opacityFor(isDark, 0.24, 0.35);
  return (
    <>
      <View style={[styles.topRight, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <Sprig x={174} y={108} size={1.2} color={colors.primary} opacity={strong} />
          <Sprig x={196} y={96} size={0.9} color={colors.primary} opacity={line + 0.06} />
          <Sparkle x={146} y={40} size={6} color={colors.primary} opacity={line} />
        </Svg>
      </View>
      <View style={[styles.bottomLeft, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <Sprig x={58} y={144} size={1.1} color={colors.primary} opacity={strong} />
          <Sparkle x={104} y={74} size={9} color={colors.primary} opacity={line} />
          <Sparkle x={132} y={110} size={5} color={colors.primaryLight} opacity={line} />
        </Svg>
      </View>
    </>
  );
};

export const PeachArt: React.FC<ArtProps> = ({ colors, isDark }) => {
  const line = opacityFor(isDark, 0.14, 0.22);
  const strong = opacityFor(isDark, 0.24, 0.35);
  return (
    <>
      <View style={[styles.topRight, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <G fill="none" stroke={colors.primary} strokeWidth={1.4} opacity={strong}>
            <Circle cx={172} cy={54} r={34} />
            <Circle cx={172} cy={54} r={22} />
            <Circle cx={172} cy={54} r={10} />
          </G>
          <Circle cx={130} cy={38} r={6} fill="none" stroke={colors.primary} strokeWidth={1.2} opacity={line} />
          <Circle cx={206} cy={96} r={4} fill="none" stroke={colors.primary} strokeWidth={1.2} opacity={line} />
        </Svg>
      </View>
      <View style={[styles.bottomLeft, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <G transform="translate(64 92)" fill="none" stroke={colors.primary} strokeWidth={1.6} strokeLinejoin="round" opacity={strong}>
            <Path d="M0 -24 C16 -36 36 -22 32 2 C28 22 8 30 -6 20 C-24 26 -36 8 -30 -10 C-26 -22 -14 -28 0 -24 Z" />
            <Path d="M0 -24 Q2 -34 12 -38 Q12 -28 0 -24 Z" />
            <Path d="M1 -2 L1 10" />
          </G>
          <G fill="none" stroke={colors.primary} strokeWidth={1.2} opacity={line}>
            <Circle cx={130} cy={116} r={6} />
            <Circle cx={150} cy={96} r={4} />
          </G>
        </Svg>
      </View>
    </>
  );
};
