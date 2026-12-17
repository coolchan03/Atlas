/**
 * The Atlantis symbol, traced from Alex's artwork (branding/source): a temple pediment on two leaning fluted columns
 * that form an "A", with a scallop shell between them. Vector, so it stays sharp at every size and density.
 *
 * - variant "tile": the app icon (navy rounded square, silver mark). Brand colours are fixed here on purpose; a logo is
 *   the one place a colour does not follow the theme.
 * - variant "round": the same on a circle, for round launcher spots and avatars.
 * - variant "glyph": the mark alone in one colour (pass the theme's text or primary colour), for top bars, sidebars,
 *   splash and about screens, so it sits in any theme, terminal included. The flutes are cut out, so whatever is
 *   behind shows through.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, G, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from '../theme';
import { TYPOGRAPHY, SPACING } from './tokens';
import { ATLANTIS_MARK_PATH } from './atlantisMarkPath';

export const BRAND = { navy: '#0C1B32', navyLight: '#1E3A5F', silver: '#E6ECF2', name: 'Atlantis' } as const;

interface MarkProps {
  size?: number;
  variant?: 'tile' | 'round' | 'glyph';
  /** Glyph colour (glyph variant). Defaults to the theme's text colour. */
  color?: string;
  accessibilityLabel?: string;
}

export const AtlantisMark: React.FC<MarkProps> = ({ size = 32, variant = 'glyph', color, accessibilityLabel = 'Atlantis' }) => {
  const { colors } = useTheme();
  const boxed = variant !== 'glyph';
  const ink = boxed ? BRAND.silver : color ?? colors.text;
  return (
    <View
      accessible={!!accessibilityLabel}
      accessibilityRole={accessibilityLabel ? 'image' : undefined}
      accessibilityLabel={accessibilityLabel || undefined}
      style={{ width: size, height: size }}
    >
      <Svg width={size} height={size} viewBox="0 0 100 100">
        {boxed ? (
          <Defs>
            <RadialGradient id="atlantisSea" cx="50%" cy="44%" r="70%">
              <Stop offset="0" stopColor={BRAND.navyLight} />
              <Stop offset="1" stopColor={BRAND.navy} />
            </RadialGradient>
          </Defs>
        ) : null}
        {variant === 'tile' ? <Rect x={0} y={0} width={100} height={100} rx={22} fill="url(#atlantisSea)" /> : null}
        {variant === 'round' ? <Circle cx={50} cy={50} r={50} fill="url(#atlantisSea)" /> : null}
        <G transform={boxed ? 'translate(19 19) scale(0.62)' : undefined}>
          <Path d={ATLANTIS_MARK_PATH} fill={ink} fillRule="evenodd" />
        </G>
      </Svg>
    </View>
  );
};

/** The symbol with the name beside it, for the desktop sidebar header, the phone top bar, splash and about screens. */
export const AtlantisWordmark: React.FC<{ size?: number; showName?: boolean; color?: string }> = ({ size = 24, showName = true, color }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.row} accessibilityRole="header" accessibilityLabel={BRAND.name}>
      <AtlantisMark size={size} color={color ?? colors.text} accessibilityLabel="" />
      {showName ? <Text style={[styles.name, { color: color ?? colors.text, fontSize: Math.round(size * 0.7) }]}>{BRAND.name}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  name: { ...TYPOGRAPHY.h2, letterSpacing: 0.4 },
});
