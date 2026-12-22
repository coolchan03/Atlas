/**
 * Small theme decorations drawn at the edges of every screen, above the navigator and never blocking touches.
 * Every palette has its own motif, in the theme colours:
 * Atlantis sea, Ocean fish, Navy compass, Rosewater bloom, True black constellation, Midnight moon, Dusk crescent,
 * Sunset rays, Dune sand, Forest pines, Mint leaves, Sakura petals, Lavender sprigs, Peach rings, Atlas classic
 * quill and book, Quiet rules, Paper clip, Mocha cup, Graphite pencil, Windows XP hills, Retro desktop dither,
 * Classic Mac pixel face, Green terminal scan lines and prompt, Neon glow grid, iOS dots, Material circles.
 * Choosing the 8-bit font adds a pixel heart and star to any other theme; the pixel themes keep their own pixels.
 * A background picture, imported theme, Multicolor or a plain look shows nothing.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../theme';
import type { ThemeMood } from '../theme/themeMood';
import { dataProps, type ArtProps } from './themeArt/common';
import { AtlantisArt, NavyArt, OceanArt, RosewaterArt } from './themeArt/waterArt';
import { BlackArt, DuneArt, DuskArt, MidnightArt, SunsetArt } from './themeArt/skyArt';
import { ForestArt, LavenderArt, MintArt, PeachArt, SakuraArt } from './themeArt/natureArt';
import { ClassicArt, GraphiteArt, MochaArt, PaperArt, QuietArt, XPArt } from './themeArt/deskArt';
import { ContrastArt, MacArt, PixelArt, RetroArt, TerminalArt } from './themeArt/pixelArt';
import { AeroArt, MaterialArt, NeonArt, SoftArt } from './themeArt/modernArt';

const ART: Partial<Record<ThemeMood, React.FC<ArtProps>>> = {
  atlantis: AtlantisArt, ocean: OceanArt, navy: NavyArt, rosewater: RosewaterArt,
  black: BlackArt, midnight: MidnightArt, dusk: DuskArt, sunset: SunsetArt, dune: DuneArt,
  forest: ForestArt, mint: MintArt, sakura: SakuraArt, lavender: LavenderArt, peach: PeachArt,
  classic: ClassicArt, quiet: QuietArt, paper: PaperArt, mocha: MochaArt, graphite: GraphiteArt, xp: XPArt,
  retro: RetroArt, mac: MacArt, terminal: TerminalArt, pixel: PixelArt, contrast: ContrastArt,
  aero: AeroArt, neon: NeonArt, soft: SoftArt, material: MaterialArt,
};

export const ThemeAtmosphere: React.FC = () => {
  const { colors, isDark, mood, backdrop, effects } = useTheme();
  const Art = ART[mood];
  if (backdrop || !Art) return null;
  return (
    <View
      pointerEvents="none"
      style={styles.layer}
      testID="theme-atmosphere"
      accessible={false}
      {...dataProps({ themeArt: mood })}
    >
      <Art colors={colors} isDark={isDark} effects={effects} />
    </View>
  );
};

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFillObject, overflow: 'hidden', zIndex: 0 },
});
