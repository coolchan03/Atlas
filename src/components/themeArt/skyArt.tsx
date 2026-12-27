/**
 * Sky motifs drawn at the edges of a screen:
 * - True black: a sparse constellation and one bright star.
 * - Midnight: a crescent moon and scattered stars.
 * - Dusk: a small crescent and a sun resting on horizon arcs.
 * - Sunset: a sun with rays and layered horizon bands.
 * - Dune: a small sun and rolling dune curves.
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

export const BlackArt: React.FC<ArtProps> = ({ colors, isDark }) => {
  const line = opacityFor(isDark, 0.14, 0.22);
  const strong = opacityFor(isDark, 0.28, 0.4);
  return (
    <>
      <View style={[styles.topRight, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <G stroke={colors.primary} strokeWidth={1} opacity={line}>
            <Path d="M124 36 L156 54 L192 42 L204 78 L166 96 L132 78 Z" fill="none" />
          </G>
          <Circle cx={124} cy={36} r={2.4} fill={colors.primary} opacity={strong} />
          <Circle cx={156} cy={54} r={2} fill={colors.primary} opacity={line} />
          <Circle cx={192} cy={42} r={1.8} fill={colors.primary} opacity={line} />
          <Circle cx={166} cy={96} r={2} fill={colors.primary} opacity={line} />
          <Circle cx={132} cy={78} r={1.6} fill={colors.primary} opacity={line} />
          <Sparkle x={204} y={78} size={9} color={colors.primary} opacity={strong} />
        </Svg>
      </View>
      <View style={[styles.bottomLeft, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <Circle cx={64} cy={76} r={30} fill="none" stroke={colors.primary} strokeWidth={1} opacity={line} />
          <Sparkle x={64} y={76} size={15} color={colors.primary} opacity={strong} />
          <Circle cx={112} cy={100} r={1.8} fill={colors.primary} opacity={line} />
          <Circle cx={90} cy={122} r={1.4} fill={colors.primary} opacity={line} />
        </Svg>
      </View>
    </>
  );
};

const Crescent: React.FC<{ x: number; y: number; size: number; color: string; opacity: number; flip?: boolean }> = ({ x, y, size, color, opacity, flip }) => (
  <Path
    d="M0 -22 A22 22 0 1 0 14 19 A17 17 0 1 1 0 -22 Z"
    fill="none"
    stroke={color}
    strokeWidth={1.6}
    strokeLinejoin="round"
    opacity={opacity}
    transform={`translate(${x} ${y}) scale(${flip ? -size : size} ${size})`}
  />
);

export const MidnightArt: React.FC<ArtProps> = ({ colors, isDark }) => {
  const line = opacityFor(isDark, 0.15, 0.23);
  const strong = opacityFor(isDark, 0.26, 0.38);
  return (
    <>
      <View style={[styles.topRight, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <Crescent x={178} y={50} size={1.1} color={colors.primary} opacity={strong} />
          <Sparkle x={134} y={38} size={8} color={colors.primary} opacity={line} />
          <Sparkle x={208} y={96} size={5} color={colors.primary} opacity={line} />
          <Circle cx={124} cy={80} r={1.6} fill={colors.primary} opacity={line} />
          <Circle cx={154} cy={104} r={1.4} fill={colors.primary} opacity={line} />
          <Circle cx={196} cy={122} r={1.6} fill={colors.primary} opacity={line} />
        </Svg>
      </View>
      <View style={[styles.bottomLeft, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <Sparkle x={52} y={82} size={12} color={colors.primary} opacity={strong} />
          <Sparkle x={94} y={110} size={6} color={colors.primary} opacity={line} />
          <Circle cx={126} cy={78} r={1.8} fill={colors.primary} opacity={line} />
          <Circle cx={38} cy={118} r={1.5} fill={colors.primary} opacity={line} />
        </Svg>
      </View>
    </>
  );
};

export const DuskArt: React.FC<ArtProps> = ({ colors, isDark }) => {
  const line = opacityFor(isDark, 0.14, 0.22);
  const strong = opacityFor(isDark, 0.24, 0.34);
  return (
    <>
      <View style={[styles.topRight, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <Crescent x={182} y={44} size={0.86} color={colors.primary} opacity={strong} />
          <Sparkle x={142} y={34} size={6} color={colors.primary} opacity={line} />
          <Sparkle x={204} y={84} size={4} color={colors.primary} opacity={line} />
          <Circle cx={148} cy={72} r={1.5} fill={colors.primary} opacity={line} />
        </Svg>
      </View>
      <View style={[styles.bottomLeft, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <G fill="none" stroke={colors.primary} strokeWidth={1.4} opacity={line}>
            <Path d="M24 120 Q110 88 196 120" />
            <Path d="M42 132 Q110 104 178 132" />
            <Path d="M62 144 Q110 122 158 144" />
          </G>
          <G fill="none" stroke={colors.primary} strokeWidth={1.6} opacity={strong}>
            <Path d="M86 112 A26 26 0 0 1 138 112 Z" />
            <Line x1={76} y1={112} x2={148} y2={112} />
          </G>
        </Svg>
      </View>
    </>
  );
};

export const SunsetArt: React.FC<ArtProps> = ({ colors, isDark }) => {
  const line = opacityFor(isDark, 0.14, 0.22);
  const strong = opacityFor(isDark, 0.25, 0.36);
  return (
    <>
      <View style={[styles.topRight, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <G transform="translate(172 52)" stroke={colors.primary} strokeWidth={1.5} strokeLinecap="round" opacity={strong} fill="none">
            <Circle cx={0} cy={0} r={20} />
            {Array.from({ length: 8 }, (_, i) => {
              const a = (Math.PI * i) / 4;
              return <Line key={i} x1={Math.cos(a) * 27} y1={Math.sin(a) * 27} x2={Math.cos(a) * 36} y2={Math.sin(a) * 36} />;
            })}
          </G>
        </Svg>
      </View>
      <View style={[styles.bottomLeft, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <G fill="none" stroke={colors.primary} strokeWidth={1.5} strokeLinecap="round" opacity={strong}>
            <Path d="M-10 114 Q50 102 110 114 T230 114" />
            <Path d="M-10 128 Q60 116 130 128 T250 128" opacity={0.75} />
            <Path d="M-10 142 Q70 132 150 142 T270 142" opacity={0.55} />
          </G>
          <Circle cx={96} cy={82} r={2.4} fill={colors.primaryLight} opacity={line} />
          <Circle cx={126} cy={98} r={1.6} fill={colors.primaryLight} opacity={line} />
        </Svg>
      </View>
    </>
  );
};

export const DuneArt: React.FC<ArtProps> = ({ colors, isDark }) => {
  const line = opacityFor(isDark, 0.14, 0.22);
  const strong = opacityFor(isDark, 0.25, 0.36);
  return (
    <>
      <View style={[styles.topRight, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <G transform="translate(178 46)" stroke={colors.primary} strokeWidth={1.4} strokeLinecap="round" opacity={strong} fill="none">
            <Circle cx={0} cy={0} r={14} />
            {Array.from({ length: 8 }, (_, i) => {
              const a = (Math.PI * i) / 4;
              return <Line key={i} x1={Math.cos(a) * 20} y1={Math.sin(a) * 20} x2={Math.cos(a) * 27} y2={Math.sin(a) * 27} />;
            })}
          </G>
          <Circle cx={140} cy={86} r={1.8} fill={colors.primary} opacity={line} />
          <Circle cx={196} cy={100} r={1.5} fill={colors.primary} opacity={line} />
        </Svg>
      </View>
      <View style={[styles.bottomLeft, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <G fill="none" stroke={colors.primary} strokeLinecap="round" opacity={strong}>
            <Path d="M-10 136 C40 100 90 100 140 132 C160 116 190 112 230 130" strokeWidth={1.8} />
            <Path d="M-10 148 C50 122 100 124 150 146" strokeWidth={1.3} opacity={0.7} />
            <Path d="M120 150 C150 128 190 126 230 142" strokeWidth={1.3} opacity={0.55} />
          </G>
        </Svg>
      </View>
    </>
  );
};
