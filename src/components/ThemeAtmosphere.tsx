/**
 * Small theme decorations drawn at the edges of every screen, above the navigator and never blocking touches:
 * - Atlantis: tide lines, bubbles and a scallop shell watermark in the tide colour.
 * - Aero glass: soft blurred colour blobs, glossy bubbles, a wind swirl and a water droplet.
 * - Retro desktop: a pixel dither corner and a bevel strip.
 * - Green terminal: scan lines and corner brackets.
 * - Neon night: glow blobs and a light grid.
 * - Soft (iOS / Material): a small dot grid.
 * A background picture, imported theme, Multicolor or a plain palette shows nothing.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, G, Line, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from '../theme';
import type { ThemeColors } from '../theme';
import { AERO_HUES, glaze } from '../design/hues';

interface ArtProps { colors: ThemeColors; isDark: boolean }
const dataProps = (map: Record<string, string> | undefined) => (map ? { dataSet: map } as object : {});

const opacityFor = (isDark: boolean, light: number, dark: number) => (isDark ? dark : light);

/** Rows of small tide waves. `width` is how many repeats fit. */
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

const AtlantisArt: React.FC<ArtProps> = ({ colors, isDark }) => {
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

const Bubble: React.FC<{ cx: number; cy: number; r: number }> = ({ cx, cy, r }) => (
  <G>
    <Circle cx={cx} cy={cy} r={r} fill={glaze(0.1)} stroke={glaze(0.62)} strokeWidth={1.2} />
    <Path d={`M${cx - r * 0.5} ${cy - r * 0.2} A ${r * 0.58} ${r * 0.58} 0 0 1 ${cx - r * 0.05} ${cy - r * 0.6}`} fill="none" stroke={glaze(0.92)} strokeWidth={1.4} strokeLinecap="round" />
    <Circle cx={cx + r * 0.45} cy={cy + r * 0.45} r={Math.max(1, r * 0.12)} fill={glaze(0.65)} />
  </G>
);

const AeroArt: React.FC<ArtProps & { effects: boolean }> = ({ colors, isDark, effects }) => {
  const drop = opacityFor(isDark, 0.42, 0.5);
  return (
    <>
      <View testID="theme-aero-glow-top" style={[styles.topRight, styles.box300]} {...dataProps(effects ? { aeroBlur: 'true' } : undefined)}>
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
      <View testID="theme-aero-glow-bottom" style={[styles.bottomLeft, styles.box300]} {...dataProps(effects ? { aeroBlur: 'true' } : undefined)}>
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

const RetroArt: React.FC<ArtProps> = ({ colors, isDark }) => {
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

const TerminalArt: React.FC<ArtProps> = ({ colors, isDark }) => {
  const op = opacityFor(isDark, 0.06, 0.1);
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
      <View style={[styles.bottomLeft, styles.cornerBracketFoot]}>
        <Svg width={44} height={44} viewBox="0 0 44 44">
          <Path d="M2 42 L14 42 M2 42 L2 30" fill="none" stroke={colors.primary} strokeWidth={1.4} opacity={0.5} />
        </Svg>
      </View>
    </>
  );
};

const NeonArt: React.FC<ArtProps> = ({ colors, isDark }) => {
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

const SoftArt: React.FC<ArtProps> = ({ colors, isDark }) => {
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

export const ThemeAtmosphere: React.FC = () => {
  const { colors, isDark, mood, backdrop, effects } = useTheme();
  if (backdrop || mood === 'plain') return null;
  return (
    <View
      pointerEvents="none"
      style={styles.layer}
      testID="theme-atmosphere"
      accessible={false}
    >
      {mood === 'atlantis' && <AtlantisArt colors={colors} isDark={isDark} />}
      {mood === 'aero' && <AeroArt colors={colors} isDark={isDark} effects={effects} />}
      {mood === 'retro' && <RetroArt colors={colors} isDark={isDark} />}
      {mood === 'terminal' && <TerminalArt colors={colors} isDark={isDark} />}
      {mood === 'neon' && <NeonArt colors={colors} isDark={isDark} />}
      {mood === 'soft' && <SoftArt colors={colors} isDark={isDark} />}
    </View>
  );
};

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFillObject, overflow: 'hidden', zIndex: 0 },
  topRight: { position: 'absolute', right: 0, top: 0 },
  bottomLeft: { position: 'absolute', left: 0, bottom: 0 },
  box220: { width: 220, height: 150 },
  box300: { width: 300, height: 250 },
  retroCorner: { right: 10, top: 44 },
  retroFoot: { left: 10, bottom: 10 },
  cornerBracket: { right: 10, top: 46 },
  cornerBracketFoot: { left: 10, bottom: 10 },
  softCorner: { right: 14, top: 52 },
  softFoot: { left: 14, bottom: 14 },
});
