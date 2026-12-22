/**
 * Pixelated motifs for the 8-bit looks, all drawn as square pixels:
 * - Retro desktop (Windows 95): a dither corner and a bevel strip.
 * - Classic Mac: the one-bit desktop checker, a pixel face and a pixel cursor.
 * - Green terminal: scan lines, corner brackets and a pixel prompt.
 * - 8-bit font on any other theme: a pixel heart, a pixel star and a checker strip.
 * - High contrast: bold checker blocks and pixel chevrons.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { G, Line, Path, Rect } from 'react-native-svg';
import { opacityFor, PixelGrid, type ArtProps } from './common';

const styles = StyleSheet.create({
  topRight: { position: 'absolute', right: 0, top: 0 },
  bottomLeft: { position: 'absolute', left: 0, bottom: 0 },
  retroCorner: { right: 10, top: 44 },
  retroFoot: { left: 10, bottom: 10 },
  cornerBracket: { right: 10, top: 46 },
  cornerBracketFoot: { left: 10, bottom: 10 },
  promptFoot: { left: 18, bottom: 60 },
  box220: { width: 220, height: 150 },
  box140: { width: 140, height: 150 },
  box100: { width: 100, height: 90 },
});

const CHECKER = Array.from({ length: 8 }, (_, r) => Array.from({ length: 8 }, (_x, c) => ((r + c) % 2 ? '1' : '0')).join(''));
const BIG_CHECKER = Array.from({ length: 6 }, (_, r) => Array.from({ length: 10 }, (_x, c) => ((r + c) % 2 ? '1' : '0')).join(''));
const CHEVRON = ['10000000', '01000000', '00100000', '00010000', '00001000', '00010000', '00100000', '01000000', '10000000'];
const UNDERSCORE = ['00000000', '00000000', '00000000', '00000000', '00000000', '11111111', '11111111'];
const HEART = ['01100110', '11111111', '11111111', '11111111', '01111110', '00111100', '00011000'];
const STAR = ['0001000', '0001000', '1111111', '0111110', '0011100', '0110110', '1100011'];
const MAC_FACE = ['00111100', '01000010', '10100101', '10000001', '10100101', '10011001', '01000010', '00111100'];
const CURSOR = ['1000000', '1100000', '1110000', '1111000', '1111100', '1101100', '1000110', '0000110'];

export const RetroArt: React.FC<ArtProps> = ({ colors, isDark }) => {
  const op = opacityFor(isDark, 0.22, 0.3);
  const cells: React.ReactNode[] = [];
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 10; col++) {
      if ((row + col) % 2 === 0) cells.push(<Rect key={`${row}-${col}`} x={col * 8} y={row * 8} width={6} height={6} fill={colors.primary} opacity={op} />);
    }
  }
  return (
    <>
      <View style={[styles.topRight, styles.retroCorner]}>
        <Svg width={80} height={48} viewBox="0 0 80 48">{cells}</Svg>
      </View>
      <View style={[styles.bottomLeft, styles.retroFoot]}>
        <Svg width={140} height={40} viewBox="0 0 140 40">
          <Rect x={0} y={26} width={140} height={4} fill={colors.primary} opacity={op} />
          <Rect x={0} y={34} width={100} height={2} fill={colors.primary} opacity={op} />
          <Rect x={0} y={12} width={52} height={10} fill="none" stroke={colors.primary} strokeWidth={1.2} opacity={op} />
          <Rect x={4} y={16} width={44} height={2} fill={colors.primary} opacity={op} />
        </Svg>
      </View>
    </>
  );
};

export const MacArt: React.FC<ArtProps> = ({ colors, isDark }) => {
  const op = opacityFor(isDark, 0.24, 0.34);
  return (
    <>
      <View style={[styles.topRight, styles.box100]}>
        <Svg width={100} height={90} viewBox="0 0 100 90">
          <PixelGrid rows={CHECKER} x={10} y={20} cell={3} color={colors.primary} opacity={op} />
          <PixelGrid rows={MAC_FACE} x={52} y={14} cell={5} color={colors.primary} opacity={op} />
        </Svg>
      </View>
      <View style={[styles.bottomLeft, styles.box140]}>
        <Svg width={140} height={150} viewBox="0 0 140 150">
          <PixelGrid rows={CURSOR} x={28} y={48} cell={5} color={colors.primary} opacity={op} />
          <PixelGrid rows={CHECKER} x={88} y={104} cell={3} color={colors.primary} opacity={op * 0.6} />
        </Svg>
      </View>
    </>
  );
};

export const TerminalArt: React.FC<ArtProps> = ({ colors, isDark }) => {
  const op = opacityFor(isDark, 0.06, 0.1);
  const prompt = opacityFor(isDark, 0.22, 0.32);
  const lines = Array.from({ length: 34 }, (_, i) => (
    <Line key={i} x1={0} x2={10} y1={i * 3 + 1} y2={i * 3 + 1} stroke={colors.primary} strokeWidth={0.7} opacity={op} />
  ));
  return (
    <>
      <View style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%" viewBox="0 0 10 100" preserveAspectRatio="none">{lines}</Svg>
      </View>
      <View style={[styles.topRight, styles.cornerBracket]}>
        <Svg width={44} height={44} viewBox="0 0 44 44">
          <Path d="M42 2 L30 2 M42 2 L42 14" fill="none" stroke={colors.primary} strokeWidth={1.4} opacity={0.5} />
        </Svg>
      </View>
      <View style={[styles.bottomLeft, styles.promptFoot]}>
        <Svg width={124} height={58} viewBox="0 0 124 58">
          <PixelGrid rows={CHEVRON} x={4} y={0} cell={5} color={colors.primary} opacity={prompt} />
          <PixelGrid rows={UNDERSCORE} x={48} y={30} cell={5} color={colors.primary} opacity={prompt} />
        </Svg>
      </View>
      <View style={[styles.bottomLeft, styles.cornerBracketFoot]}>
        <Svg width={44} height={44} viewBox="0 0 44 44">
          <Path d="M2 42 L14 42 M2 42 L2 30" fill="none" stroke={colors.primary} strokeWidth={1.4} opacity={0.5} />
        </Svg>
      </View>
    </>
  );
};

export const PixelArt: React.FC<ArtProps> = ({ colors, isDark }) => {
  const op = opacityFor(isDark, 0.22, 0.32);
  const faint = opacityFor(isDark, 0.14, 0.22);
  return (
    <>
      <View style={[styles.topRight, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <PixelGrid rows={HEART} x={150} y={28} cell={6} color={colors.primary} opacity={op} />
          <PixelGrid rows={['10101', '01010', '10101']} x={124} y={98} cell={4} color={colors.primary} opacity={faint} />
        </Svg>
      </View>
      <View style={[styles.bottomLeft, styles.box140]}>
        <Svg width={140} height={150} viewBox="0 0 140 150">
          <PixelGrid rows={STAR} x={34} y={38} cell={6} color={colors.primary} opacity={op} />
          <PixelGrid rows={['101010101', '010101010', '101010101']} x={36} y={108} cell={4} color={colors.primary} opacity={faint} />
        </Svg>
      </View>
    </>
  );
};

export const ContrastArt: React.FC<ArtProps> = ({ colors, isDark }) => {
  const op = opacityFor(isDark, 0.26, 0.36);
  return (
    <>
      <View style={[styles.topRight, styles.box220]}>
        <Svg width={220} height={150} viewBox="0 0 220 150">
          <PixelGrid rows={BIG_CHECKER} x={138} y={32} cell={7} color={colors.primary} opacity={op} />
        </Svg>
      </View>
      <View style={[styles.bottomLeft, styles.box140]}>
        <Svg width={140} height={150} viewBox="0 0 140 150">
          <G transform="translate(0 22)">
            <PixelGrid rows={CHEVRON} x={18} y={0} cell={5} color={colors.primary} opacity={op} />
            <PixelGrid rows={CHEVRON} x={72} y={0} cell={5} color={colors.primary} opacity={op} />
          </G>
        </Svg>
      </View>
    </>
  );
};
