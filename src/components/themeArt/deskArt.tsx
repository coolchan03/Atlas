/**
 * Desk and hobby motifs drawn at the edges of a screen:
 * - Atlas classic: a quill feather and an open book.
 * - Quiet: thin rules and a small diamond.
 * - Paper: ruled lines, a paper clip and stacked sheets.
 * - Mocha: a steaming cup, a coffee ring and beans.
 * - Graphite: pencil hatching and a pencil.
 * - Windows XP: a cloud, a small sun and rolling hills.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Line, Path, Rect } from 'react-native-svg';
import { opacityFor, type ArtProps } from './common';

const styles = StyleSheet.create({
  topRight: { position: 'absolute', right: 0, top: 0 },
  bottomLeft: { position: 'absolute', left: 0, bottom: 0 },
  box220: { width: 220, height: 150 },
  box200: { width: 200, height: 140 },
});

export const ClassicArt: React.FC<ArtProps> = ({ colors, isDark }) => {
  const line = opacityFor(isDark, 0.13, 0.2);
  const strong = opacityFor(isDark, 0.24, 0.35);
  return (
    <>
      <View style={[styles.topRight, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <G stroke={colors.primary} fill="none" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" opacity={strong}>
            <Path d="M130 24 C154 22 186 36 204 30 C190 58 160 72 136 68 C130 54 128 38 130 24 Z" />
            <Path d="M136 68 L112 108" />
            <Path d="M140 44 C160 46 178 42 194 36" strokeWidth={1.1} />
            <Path d="M148 56 C164 58 178 54 190 48" strokeWidth={1.1} />
          </G>
          <G stroke={colors.primary} strokeWidth={1.1} strokeLinecap="round" opacity={line}>
            <Line x1={118} y1={124} x2={210} y2={124} />
            <Line x1={142} y1={136} x2={202} y2={136} />
          </G>
        </Svg>
      </View>
      <View style={[styles.bottomLeft, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <G transform="translate(20 88)" fill="none" stroke={colors.primary} strokeWidth={1.5} strokeLinejoin="round" opacity={strong}>
            <Path d="M0 0 C24 -12 52 -12 76 0 L76 36 C52 26 24 26 0 36 Z" />
            <Path d="M76 0 C100 -12 128 -12 152 0 L152 36 C128 26 100 26 76 36 Z" />
            <Path d="M76 0 L76 36" />
            <Path d="M16 12 C32 6 46 6 60 10 M92 10 C106 6 120 6 136 12" strokeWidth={1} />
          </G>
        </Svg>
      </View>
    </>
  );
};

export const QuietArt: React.FC<ArtProps> = ({ colors, isDark }) => {
  const line = opacityFor(isDark, 0.14, 0.22);
  const strong = opacityFor(isDark, 0.24, 0.34);
  return (
    <>
      <View style={[styles.topRight, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <G stroke={colors.primary} strokeWidth={1.2} fill="none" opacity={line} strokeLinecap="round">
            <Line x1={148} y1={40} x2={204} y2={40} />
            <Line x1={170} y1={48} x2={204} y2={48} />
            <Path d="M184 64 L192 72 L184 80 L176 72 Z" />
          </G>
          <Circle cx={166} cy={72} r={2.2} fill={colors.primary} opacity={strong} />
        </Svg>
      </View>
      <View style={[styles.bottomLeft, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <G stroke={colors.primary} strokeWidth={1.2} strokeLinecap="round" opacity={line} fill="none">
            <Line x1={26} y1={96} x2={132} y2={96} />
            <Line x1={26} y1={108} x2={100} y2={108} />
            <Line x1={52} y1={128} x2={120} y2={128} />
          </G>
          <Circle cx={38} cy={128} r={3.2} fill={colors.primary} opacity={strong} />
        </Svg>
      </View>
    </>
  );
};

export const PaperArt: React.FC<ArtProps> = ({ colors, isDark }) => {
  const line = opacityFor(isDark, 0.13, 0.2);
  const strong = opacityFor(isDark, 0.24, 0.35);
  return (
    <>
      <View style={[styles.topRight, styles.box200]}>
        <Svg width={200} height={140} viewBox="0 0 200 140">
          <G stroke={colors.primaryLight} strokeWidth={1.2} strokeLinecap="round" opacity={line}>
            <Line x1={22} y1={54} x2={140} y2={54} />
            <Line x1={22} y1={70} x2={122} y2={70} />
            <Line x1={22} y1={86} x2={132} y2={86} />
          </G>
          <G transform="translate(168 46) rotate(24)" fill="none" stroke={colors.primary} strokeWidth={1.6} strokeLinecap="round" opacity={strong}>
            <Path d="M-8 -22 L-8 18 C-8 28 8 28 8 18 L8 -28 C8 -40 -14 -40 -14 -28 L-14 14" />
          </G>
        </Svg>
      </View>
      <View style={[styles.bottomLeft, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <G transform="translate(28 74)" fill="none" stroke={colors.primary} strokeWidth={1.4} opacity={strong}>
            <Rect x={14} y={0} width={76} height={54} />
            <Rect x={7} y={7} width={76} height={54} />
            <Rect x={0} y={14} width={76} height={54} />
            <Line x1={12} y1={32} x2={60} y2={32} strokeWidth={1} />
            <Line x1={12} y1={44} x2={48} y2={44} strokeWidth={1} />
          </G>
        </Svg>
      </View>
    </>
  );
};

export const MochaArt: React.FC<ArtProps> = ({ colors, isDark }) => {
  const line = opacityFor(isDark, 0.13, 0.2);
  const strong = opacityFor(isDark, 0.24, 0.35);
  return (
    <>
      <View style={[styles.topRight, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <G transform="translate(128 42)" fill="none" stroke={colors.primary} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" opacity={strong}>
            <Path d="M0 22 L64 22 L58 54 C56 62 50 66 42 66 L22 66 C14 66 8 62 6 54 Z" />
            <Path d="M64 30 C80 30 80 50 62 50" />
            <Path d="M18 10 C14 2 22 -2 18 -10" />
            <Path d="M34 10 C30 2 38 -2 34 -10" />
            <Path d="M50 10 C46 2 54 -2 50 -10" />
          </G>
        </Svg>
      </View>
      <View style={[styles.bottomLeft, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <G transform="translate(52 102)" fill="none" stroke={colors.primary} opacity={line} strokeWidth={1.4}>
            <Circle cx={0} cy={0} r={30} />
            <Circle cx={0} cy={0} r={25} strokeWidth={1} />
          </G>
          <G stroke={colors.primary} strokeWidth={1.5} opacity={strong} fill="none">
            <Ellipse cx={118} cy={112} rx={10} ry={7} transform="rotate(-24 118 112)" />
            <Path d="M110 116 C116 112 122 112 126 108" />
            <Ellipse cx={96} cy={132} rx={10} ry={7} transform="rotate(18 96 132)" />
            <Path d="M88 130 C94 132 100 136 104 136" />
          </G>
        </Svg>
      </View>
    </>
  );
};

export const GraphiteArt: React.FC<ArtProps> = ({ colors, isDark }) => {
  const line = opacityFor(isDark, 0.14, 0.22);
  const strong = opacityFor(isDark, 0.24, 0.35);
  return (
    <>
      <View style={[styles.topRight, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <G stroke={colors.primary} strokeWidth={1.2} opacity={line}>
            <Rect x={112} y={28} width={106} height={58} fill="none" />
            {Array.from({ length: 6 }, (_, i) => (
              <Line key={i} x1={116 + i * 12} y1={84} x2={154 + i * 12} y2={30} />
            ))}
          </G>
        </Svg>
      </View>
      <View style={[styles.bottomLeft, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <G transform="translate(40 92) rotate(-32)" fill="none" stroke={colors.primary} strokeWidth={1.5} strokeLinejoin="round" opacity={strong}>
            <Rect x={0} y={0} width={110} height={20} />
            <Path d="M0 0 L-26 10 L0 20 Z" />
            <Path d="M-10 10 L0 6 L0 14 Z" fill={colors.primary} fillOpacity={0.4} />
            <Line x1={8} y1={0} x2={8} y2={20} />
            <Line x1={16} y1={0} x2={16} y2={20} />
            <Line x1={92} y1={0} x2={92} y2={20} />
          </G>
        </Svg>
      </View>
    </>
  );
};

export const XPArt: React.FC<ArtProps> = ({ colors, isDark }) => {
  const line = opacityFor(isDark, 0.14, 0.22);
  const strong = opacityFor(isDark, 0.24, 0.35);
  return (
    <>
      <View style={[styles.topRight, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <G fill="none" stroke={colors.primary} strokeWidth={1.5} strokeLinejoin="round" opacity={strong}>
            <Path d="M96 78 C88 78 84 70 88 62 C84 52 96 44 106 50 C112 38 132 38 136 50 C150 46 160 56 154 68 C164 68 164 78 154 78 Z" />
            <Circle cx={186} cy={42} r={14} />
            <Line x1={186} y1={20} x2={186} y2={14} strokeLinecap="round" />
            <Line x1={206} y1={42} x2={212} y2={42} strokeLinecap="round" />
            <Line x1={200} y1={28} x2={205} y2={23} strokeLinecap="round" />
          </G>
        </Svg>
      </View>
      <View style={[styles.bottomLeft, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <Path d="M-10 130 C40 98 92 98 140 126 C158 114 190 110 230 128" fill="none" stroke={colors.success} strokeWidth={2.4} strokeLinecap="round" opacity={strong} />
          <Path d="M-10 144 C50 122 100 124 152 144" fill="none" stroke={colors.primary} strokeWidth={1.4} strokeLinecap="round" opacity={line} />
        </Svg>
      </View>
    </>
  );
};
